import "server-only";
import { createHash } from "node:crypto";
import { z } from "zod";
import { overFetch } from "@/lib/over/http";
import type { Deal } from "@/types/property";

/**
 * One thin seam per external provider so the source can be swapped later. The
 * deals are the Tax Authority's sales register, served per block by over.org.il
 * (docs/data-sources.md). Only this interface leaks outward.
 */
export interface DealsProvider {
  /** All home sales in a block since `yearsBack`, cleaned + validated. */
  fetchDeals(gush: number, yearsBack: number): Promise<Deal[]>;
}

/** Where the deals come from and how far they reach, for the pages that say so. */
export const REGISTER = {
  url: "https://www.over.org.il/projects/deals",
  lastDeal: "17.9.2026",
  checkedAt: "דצמבר 2026",
} as const;

const RawDealSchema = z.object({
  date: z.iso.date(),
  amount: z.number().positive(),
  nature: z.string(),
  area_sqm: z.number().positive(),
  rooms: z.number().nullish(),
  portion_fraction: z.number().positive(),
  sub_parcel: z.string().nullish(),
  gush: z.coerce.number().int().positive(),
  helka: z.coerce.number().int().nonnegative(),
  addresses: z.array(z.string()).nullish(),
});
type RawDeal = z.infer<typeof RawDealSchema>;

const PageSchema = z.object({ data: z.array(z.unknown()), total: z.number() });
const PAGE = 200; // the API's maximum
const MAX_PAGES = 5;

// Dwellings only: shops, offices, storage and land price very differently per
// m². "מגורים" is left out on purpose — the source reports that 99% of those
// rows have no room count and most are land or rights, not homes.
export const DWELLINGS = new Set([
  "דירה בבית קומות",
  "ד. מגורים",
  "דירת גן",
  "דירת גג",
  "דירת נופש",
  "קוטג' חד משפחתי",
  "קוטג' דו משפחתי",
  "קוטג' טורי",
  "בית בודד",
]);

// Sanity window for ₪/m² in Israel — anything outside is a typo/fabrication.
export const MIN_PPSQM = 3_000;
export const MAX_PPSQM = 250_000;

// Portions are published rounded to 3 decimals: thirds sum to 0.999.
const WHOLE = 0.99;

// The capital-gains exemption ceiling for a single home (2024–2027). A dearer
// sale is reported as two rows: exactly this amount, plus the taxed remainder.
export const EXEMPTION_CEILING = 5_008_000;

const sameHomeSameDay = (r: RawDeal) =>
  [r.gush, r.helka, r.sub_parcel, r.date, r.area_sqm, r.rooms].join("|");
const total = (rows: RawDeal[]) => rows.reduce((sum, r) => sum + r.amount, 0);

/**
 * The register has a row per tax declaration, not per sale, so rows are
 * assembled back into sales of whole homes:
 * - Sellers' shares: `amount` covers only `portion_fraction` of the home while
 *   `area_sqm` is all of it. Shares that add up to the home are summed; a share
 *   sold alone (typically between heirs or spouses) is not a market sale and is
 *   dropped.
 * - A sale split at the exemption ceiling is summed.
 */
export function wholeSales(rows: RawDeal[]): RawDeal[] {
  const sales: RawDeal[] = [];

  const whole = Map.groupBy(rows.filter((r) => r.portion_fraction >= WHOLE), sameHomeSameDay);
  for (const group of whole.values()) {
    const split = group.length === 2 && group.filter((r) => r.amount === EXEMPTION_CEILING).length === 1;
    if (split) sales.push({ ...group[0], amount: total(group) });
    else sales.push(...group);
  }

  const shared = Map.groupBy(rows.filter((r) => r.portion_fraction < WHOLE), sameHomeSameDay);
  for (const group of shared.values()) {
    const portion = group.reduce((sum, r) => sum + r.portion_fraction, 0);
    if (portion >= WHOLE && portion <= 2 - WHOLE) {
      sales.push({ ...group[0], amount: total(group), portion_fraction: 1 });
    }
  }
  return sales;
}

// Stable hash of the identifying fields → idempotent key that also collapses
// exact-duplicate rows.
const stableId = (parts: (string | number | null | undefined)[]) =>
  createHash("sha1").update(parts.join("|")).digest("hex").slice(0, 16);

function toDeal(r: RawDeal): Deal {
  return {
    id: stableId([r.gush, r.helka, r.sub_parcel, r.date, r.amount, r.area_sqm, r.rooms]),
    gush: r.gush,
    helka: r.helka || null,
    address: r.addresses?.[0] ?? null,
    dealDate: new Date(r.date),
    amount: Math.round(r.amount),
    area: r.area_sqm,
    rooms: r.rooms || null,
  };
}

/**
 * First day of the sales window, at midnight UTC like the sale dates. The source
 * query and the cache read share it, so a block yields the same sales from both.
 */
export function windowStart(yearsBack: number): Date {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear() - yearsBack, now.getUTCMonth(), now.getUTCDate()));
}

export const taxAuthorityDeals: DealsProvider = {
  async fetchDeals(gush, yearsBack) {
    const from = windowStart(yearsBack);

    const rows: unknown[] = [];
    for (let page = 0; page < MAX_PAGES; page++) {
      const { data, total } = await overFetch(
        "/deals/search",
        { gush, date_from: from.toISOString().slice(0, 10), limit: PAGE, offset: page * PAGE },
        PageSchema,
      );
      rows.push(...data);
      if (data.length === 0 || rows.length >= total) break;
    }

    // Rows without an area, amount or portion can't yield a ₪/m²: skip them.
    const homes = rows
      .flatMap((row) => RawDealSchema.safeParse(row).data ?? [])
      .filter((r) => DWELLINGS.has(r.nature));

    const deals = wholeSales(homes).filter((r) => {
      const ppsqm = r.amount / r.area_sqm;
      return ppsqm >= MIN_PPSQM && ppsqm <= MAX_PPSQM && Date.parse(r.date) <= Date.now();
    });
    return [...new Map(deals.map(toDeal).map((d) => [d.id, d])).values()].sort(
      (a, b) => +b.dealDate! - +a.dealDate!, // newest first, like the cache read
    );
  },
};
