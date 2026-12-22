import "server-only";
import { z } from "zod";
import { parseAddress } from "@/lib/geo/parse";
import { overFetch } from "@/lib/over/http";
import type { GeoCandidate, GeocodeOutcome, GeoPoint } from "@/types/property";

/**
 * One thin seam per external provider so the source can be swapped later; the
 * interface is the only thing the rest of the app depends on.
 */
export interface GeocodeProvider {
  // address (Hebrew free text) → its land-registry block, or a typed
  // "needs disambiguation" / "no match" rather than a guess.
  geocode(address: string): Promise<GeocodeOutcome>;
}

// Boundary validation: only the fields we rely on, the rest is ignored.
const SettlementSchema = z.object({
  match: z.object({ code: z.number(), name: z.string() }).nullable(),
});
const StreetsSchema = z.object({
  data: z.array(
    z.object({ name: z.string(), settlement_code: z.number(), settlement_name: z.string() }),
  ),
});
const LookupSchema = z.object({
  data: z.array(
    z.object({
      identity: z.object({
        gush: z.number().int().positive(),
        helka: z.number().int().nonnegative(),
        settlement: z.object({ code: z.number().nullish() }).nullish(),
        addresses: z
          .array(
            z.object({
              street: z.string().nullish(), // missing on some parcels in a radius search
              house: z.number().nullish(),
              suffix: z.string().nullish(),
              lat: z.number().nullish(),
              lon: z.number().nullish(),
              point_source: z.string().nullish(),
            }),
          )
          .nullish(),
      }),
    }),
  ),
});

const MAX_OPTIONS = 5;
const SETTLEMENT_TTL_S = 30 * 86_400; // names are stable; the endpoint can take 15s

// The register writes "תל אביב -יפו".
const cityLabel = (name: string) => name.replace(/\s*-\s*/g, "-");

type City = { code: number; name: string };

// The one point source that misplaces addresses across the country: "יפו" in
// Jerusalem lands in Rahat, "בורוכוב" in Givatayim lands in Hurfeish.
const UNRELIABLE_POINTS = "govmap_address";
// Real houses with such a point were within 80 m of another house on their street,
// misplaced ones over 1 km away.
const MAX_STRAY_M = 300;

/** Metres between two points, flat-earth: exact enough within a street. */
function metres(a: GeoPoint, b: GeoPoint): number {
  const M_PER_DEGREE = 111_200;
  const east = (a.lon - b.lon) * Math.cos((a.lat * Math.PI) / 180);
  return Math.hypot(a.lat - b.lat, east) * M_PER_DEGREE;
}

/** The houses a lookup returns, each with its parcel, those of `city` first. */
async function lookup(city: City, query: Record<string, string | number>) {
  const { data } = await overFetch(
    "/nadlan/lookup",
    { ...query, fields: "identity,addresses", limit: 200 },
    LookupSchema,
  );
  const houses = data.flatMap(({ identity }) => {
    // The source matches the address to the city. The parcel's own settlement is
    // the one its block is registered under, and near a border that is often the
    // neighbour: עמישב 40 is in Tel Aviv, on a Givatayim block. A mismatch is only
    // suspect when the point is an unreliable one.
    const inCity = identity.settlement?.code === city.code;
    return (identity.addresses ?? []).flatMap((a) =>
      a.street != null && a.house != null && a.lat != null && a.lon != null
        ? [{
            street: a.street,
            house: a.house,
            suffix: a.suffix ?? null,
            point: { lat: a.lat, lon: a.lon },
            gush: identity.gush,
            helka: identity.helka || null,
            inCity,
            trusted: inCity || a.point_source !== UNRELIABLE_POINTS,
          }]
        : [],
    );
  });
  return houses.sort((a, b) => Number(b.inCity) - Number(a.inCity));
}

type House = Awaited<ReturnType<typeof lookup>>[number];

/** Every known house on `street` in `city`, or only those numbered `house`. */
const housesOn = (city: City, street: string, house: number | null) =>
  lookup(city, { city: city.name, street, ...(house != null ? { number: house } : {}) });

const ambiguous = (labels: string[]): GeocodeOutcome => {
  const options: GeoCandidate[] = [...new Set(labels)].slice(0, MAX_OPTIONS).map((label) => ({ label }));
  return options.length ? { ok: false, reason: "ambiguous", options } : { ok: false, reason: "no-match" };
};

export const overGeocoder: GeocodeProvider = {
  async geocode(raw) {
    const { text, house, suffix, splits } = parseAddress(raw);
    if (!text) return { ok: false, reason: "no-match" };

    const number = `${house ?? ""}${suffix ?? ""}`;

    const tried = new Set<number>();
    for (const { street, city: cityText } of splits) {
      const { match: city } = await overFetch(
        "/settlements/resolve",
        { q: cityText },
        SettlementSchema,
        { revalidate: SETTLEMENT_TTL_S },
      );
      if (!city) continue;
      tried.add(city.code);
      const cityName = cityLabel(city.name);

      const exact =
        house != null
          ? (await housesOn(city, street, house)).filter((h) => h.house === house)
          : [];
      const found = (houses: House[]): GeocodeOutcome | null => {
        const hit = houses.find((h) => h.suffix === suffix) ?? houses[0];
        return hit
          ? {
              ok: true,
              result: {
                address: { raw, street: hit.street, houseNumber: number, city: cityName },
                point: hit.point,
                gush: hit.gush,
                helka: hit.helka,
              },
            }
          : null;
      };
      const sure = found(exact.filter((h) => h.trusted));
      if (sure) return sure;

      // A suspect point still counts when it lies on the street itself.
      const all = await housesOn(city, street, null);
      const trusted = all.filter((h) => h.trusted);
      const onStreet = (h: House) =>
        h.trusted || trusted.some((t) => metres(t.point, h.point) <= MAX_STRAY_M);
      const likely = found(exact.filter(onStreet));
      if (likely) return likely;

      const wanted = house ?? 0;
      const known = all.filter(onStreet);
      known.sort((a, b) => Math.abs(a.house - wanted) - Math.abs(b.house - wanted));

      // A street on a city border has each side registered in another city: עמישב 39
      // is in Givatayim and 40, across the road, in Tel Aviv. So look for the house
      // around its nearest neighbour, whatever its city.
      if (house != null && known.length) {
        const { street: name, point } = known[0];
        const around = await lookup(city, { ...point, radius_m: MAX_STRAY_M });
        const across = found(around.filter((h) => h.street === name && h.house === house));
        if (across) return across;
      }

      // The house isn't registered (or none was given) → offer real ones, nearest first.
      if (known.length) return ambiguous(known.map((h) => `${h.street} ${h.house}, ${cityName}`));
      // Not a street of that city, so the city was probably misread: try the next split.
    }

    // No city that has this street → offer the cities that do, except those just
    // tried: that link would lead straight back here.
    const { data } = await overFetch("/nadlan/streets", { q: text.slice(0, 80), limit: 20 }, StreetsSchema);
    return ambiguous(
      data
        .filter((s) => !tried.has(s.settlement_code))
        .map((s) => `${[s.name, number].filter(Boolean).join(" ")}, ${cityLabel(s.settlement_name)}`),
    );
  },
};
