import "server-only";
import { z } from "zod";
import { parseAddress } from "@/lib/geo/parse";
import { overFetch } from "@/lib/over/http";
import type { GeoCandidate, GeocodeOutcome } from "@/types/property";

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
  data: z.array(z.object({ name: z.string(), settlement_name: z.string() })),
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
              street: z.string(),
              house: z.number().nullish(),
              suffix: z.string().nullish(),
              lat: z.number().nullish(),
              lon: z.number().nullish(),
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

/** Every known house on `street` in `city`, each with its parcel. */
async function housesOn(city: City, street: string, house: number | null) {
  const { data } = await overFetch(
    "/nadlan/lookup",
    {
      city: city.name,
      street,
      ...(house != null ? { number: house } : {}),
      fields: "identity,addresses",
      limit: 200,
    },
    LookupSchema,
  );
  return data.flatMap(({ identity }) =>
    // The source also returns same-named streets in other towns ("יפו" in
    // Jerusalem yields a parcel in Rahat), so the settlement is checked here.
    identity.settlement?.code === city.code
      ? (identity.addresses ?? []).flatMap((a) =>
          a.house != null && a.lat != null && a.lon != null
            ? [{
                street: a.street,
                house: a.house,
                suffix: a.suffix ?? null,
                point: { lat: a.lat, lon: a.lon },
                gush: identity.gush,
                helka: identity.helka || null,
              }]
            : [],
        )
      : [],
  );
}

const ambiguous = (labels: string[]): GeocodeOutcome => {
  const options: GeoCandidate[] = [...new Set(labels)].slice(0, MAX_OPTIONS).map((label) => ({ label }));
  return options.length ? { ok: false, reason: "ambiguous", options } : { ok: false, reason: "no-match" };
};

export const overGeocoder: GeocodeProvider = {
  async geocode(raw) {
    const { text, house, suffix, splits } = parseAddress(raw);
    if (!text) return { ok: false, reason: "no-match" };

    const number = `${house ?? ""}${suffix ?? ""}`;

    for (const { street, city: cityText } of splits) {
      const { match: city } = await overFetch(
        "/settlements/resolve",
        { q: cityText },
        SettlementSchema,
        { revalidate: SETTLEMENT_TTL_S },
      );
      if (!city) continue;
      const cityName = cityLabel(city.name);

      if (house != null) {
        const exact = (await housesOn(city, street, house)).filter((h) => h.house === house);
        const hit = exact.find((h) => h.suffix === suffix) ?? exact[0];
        if (hit) {
          return {
            ok: true,
            result: {
              address: { raw, street: hit.street, houseNumber: number, city: cityName },
              point: hit.point,
              gush: hit.gush,
              helka: hit.helka,
            },
          };
        }
      }

      // The street exists but this house isn't registered (or none was given) →
      // offer real houses on it, nearest first.
      const wanted = house ?? 0;
      const known = await housesOn(city, street, null);
      known.sort((a, b) => Math.abs(a.house - wanted) - Math.abs(b.house - wanted));
      if (known.length) return ambiguous(known.map((h) => `${h.street} ${h.house}, ${cityName}`));
      // Not a street of that city, so the city was probably misread: try the next split.
    }

    // No city that has this street → offer the cities that do.
    const { data } = await overFetch("/nadlan/streets", { q: text.slice(0, 80), limit: 20 }, StreetsSchema);
    return ambiguous(
      data.map((s) => `${[s.name, number].filter(Boolean).join(" ")}, ${cityLabel(s.settlement_name)}`),
    );
  },
};
