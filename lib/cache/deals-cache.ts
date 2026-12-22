import "server-only";
import { and, desc, eq, gte } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { overGeocoder } from "@/lib/geo/provider";
import { taxAuthorityDeals } from "@/lib/deals/provider";
import type { Address, Deal, GeoCandidate, GeocodeOutcome } from "@/types/property";

/**
 * The cache-first gateway to all external data ("the fridge"): address → block
 * → deals, every step served from Neon before any source call. This is the ONLY
 * place deals are written.
 *
 * Two caches compound so a repeat search of the same address makes ZERO source
 * calls: `geo_cache` maps the address → gush/helka, and `gush_sync` + `deals`
 * hold the block's transactions (7-day TTL). Either one is still used past its
 * TTL when the source is down.
 */
const DEALS_TTL_MS = 7 * 86_400_000; // refetch deals after a week
/** Sales older than this are ignored. */
export const YEARS_BACK = 2;
const GEO_TTL_MS = 180 * 86_400_000; // re-geocode occasionally to self-heal

export type Resolution =
  | {
      kind: "ok";
      address: Address;
      gush: number;
      helka: number | null;
      deals: Deal[];
      source: "cache" | "live";
      fetchedAt: Date; // when the deals left the source
    }
  | { kind: "no-match" }
  | { kind: "ambiguous"; options: GeoCandidate[] }
  | { kind: "no-data"; address: Address };

const { deals, gushSync, geoCache, aiSummary } = schema;

/** Cached Gemini narrative for an exact prompt hash, or null on a miss. */
export async function getCachedSummary(key: string): Promise<string | null> {
  const [row] = await getDb()
    .select({ summary: aiSummary.summary })
    .from(aiSummary)
    .where(eq(aiSummary.id, key))
    .limit(1);
  return row?.summary ?? null;
}

/** Store a narrative under its prompt hash (idempotent). */
export async function storeSummary(key: string, summary: string): Promise<void> {
  await getDb()
    .insert(aiSummary)
    .values({ id: key, summary })
    .onConflictDoNothing({ target: aiSummary.id });
}

const norm = (s: string) => s.trim().replace(/\s+/g, " ");

function rowToDeal(r: typeof deals.$inferSelect): Deal {
  const { id, gush, helka, address, dealDate, amount, area, rooms } = r;
  return { id, gush, helka, address, dealDate, amount, area, rooms };
}

async function lastSync(gush: number): Promise<Date | null> {
  const [row] = await getDb()
    .select({ syncedAt: gushSync.syncedAt })
    .from(gushSync)
    .where(eq(gushSync.gush, gush))
    .limit(1);
  return row?.syncedAt ?? null;
}

async function cachedDeals(gush: number, yearsBack: number): Promise<Deal[]> {
  const cutoff = new Date(Date.now() - yearsBack * 365.25 * 86_400_000);
  const rows = await getDb()
    .select()
    .from(deals)
    .where(and(eq(deals.gush, gush), gte(deals.dealDate, cutoff)))
    .orderBy(desc(deals.dealDate));
  return rows.map(rowToDeal);
}

async function refreshDeals(gush: number, yearsBack: number, syncedAt: Date): Promise<Deal[]> {
  const fresh = await taxAuthorityDeals.fetchDeals(gush, yearsBack);
  if (fresh.length === 0) return [];

  // Replace the block rather than merge into it: rows from an earlier pull (or
  // an earlier source) describe the same sales under other ids and would be
  // counted twice. One batch = one transaction.
  const db = getDb();
  await db.batch([
    db.delete(deals).where(eq(deals.gush, gush)),
    db.insert(deals).values(fresh).onConflictDoNothing({ target: deals.id }),
    db
      .insert(gushSync)
      .values({ gush, syncedAt })
      .onConflictDoUpdate({ target: gushSync.gush, set: { syncedAt } }),
  ]);
  return fresh;
}

type Location = { address: Address; gush: number; helka: number | null };

/** Address → block, from the cache or the geocoder. */
async function locate(
  rawAddress: string,
): Promise<{ ok: true; at: Location } | Extract<GeocodeOutcome, { ok: false }>> {
  const db = getDb();
  const addr = norm(rawAddress);
  const [row] = await db.select().from(geoCache).where(eq(geoCache.addr, addr)).limit(1);
  const cached: Location | null =
    row?.gush != null
      ? { address: { raw: rawAddress, city: row.city ?? undefined }, gush: row.gush, helka: row.helka }
      : null;
  if (cached && Date.now() - row.syncedAt.getTime() < GEO_TTL_MS) return { ok: true, at: cached };

  let g: GeocodeOutcome;
  try {
    g = await overGeocoder.geocode(rawAddress);
  } catch (err) {
    if (cached) return { ok: true, at: cached }; // an address rarely changes block
    throw err;
  }
  if (!g.ok) return g;

  const { address, point, gush, helka } = g.result;
  const geoRow = {
    x: point.lon,
    y: point.lat,
    gush,
    helka,
    city: address.city ?? null,
    syncedAt: new Date(),
  };
  await db
    .insert(geoCache)
    .values({ addr, ...geoRow })
    .onConflictDoUpdate({ target: geoCache.addr, set: geoRow });
  return { ok: true, at: { address, gush, helka } };
}

/** Address → cached valuation data, cache-first end to end. */
export async function resolveValuation(rawAddress: string, yearsBack = YEARS_BACK): Promise<Resolution> {
  const located = await locate(rawAddress);
  if (!located.ok) {
    return located.reason === "ambiguous"
      ? { kind: "ambiguous", options: located.options }
      : { kind: "no-match" };
  }
  const { address, gush, helka } = located.at;

  const synced = await lastSync(gush);
  const fromCache = async (): Promise<Resolution | null> => {
    if (!synced) return null;
    const cached = await cachedDeals(gush, yearsBack);
    return cached.length
      ? { kind: "ok", address, gush, helka, deals: cached, source: "cache", fetchedAt: synced }
      : null;
  };

  if (synced && Date.now() - synced.getTime() < DEALS_TTL_MS) {
    const fresh = await fromCache();
    if (fresh) return fresh;
  }

  const now = new Date();
  let live: Deal[];
  try {
    live = await refreshDeals(gush, yearsBack, now);
  } catch (err) {
    const stale = await fromCache();
    if (stale) return stale;
    throw err;
  }
  if (live.length === 0) return { kind: "no-data", address };
  return { kind: "ok", address, gush, helka, deals: live, source: "live", fetchedAt: now };
}
