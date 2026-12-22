/**
 * Domain types for the valuation flow. What enters from outside is validated with
 * Zod where it enters: the user's input here, the source's responses next to each
 * provider. The rest is built by our own code from validated data, so plain types.
 */
import { z } from "zod";

/** What the user typed (Hebrew free-text), optionally split into parts. */
export type Address = { raw: string; city?: string; street?: string; houseNumber?: string };

/** Block / parcel identifiers — the Israeli land registry key. */
type GushHelka = { gush: number; helka: number | null };

/** WGS84 coordinates, degrees. */
export type GeoPoint = { lat: number; lon: number };

/** Output of geocoding: the parsed address and the registry block it sits in. */
type GeoResult = {
  address: Address;
  point: GeoPoint;
  gush: number;
  helka: number | null;
};

/** A geocode candidate offered to the user when the address is ambiguous. */
export type GeoCandidate = { label: string };

/** Geocoding is a trust boundary: success, no match, or needs disambiguation. */
export type GeocodeOutcome =
  | { ok: true; result: GeoResult }
  | { ok: false; reason: "no-match" }
  | { ok: false; reason: "ambiguous"; options: GeoCandidate[] };

/** A single cleaned transaction for a block (mirrors the cache row, sans fetchedAt). */
export type Deal = {
  id: string; // stable hash of the deal (idempotent upsert key)
  gush: number;
  helka: number | null;
  address: string | null;
  dealDate: Date | null;
  amount: number | null; // ₪
  area: number | null; // m²
  rooms: number | null;
};

/**
 * Building condition/age — a user-set knob the comparable deals can't capture
 * (the sale data has no build year or condition). Applies a transparent
 * adjustment to the estimate; see CONDITION_LABELS for the factor.
 */
export const PropertyConditionSchema = z.enum(["renovated", "standard", "needs_renovation"]);
export type PropertyCondition = z.infer<typeof PropertyConditionSchema>;

/** Hebrew label per condition (the % adjustment itself lives in lib/stats). */
export const CONDITION_LABELS: Record<PropertyCondition, string> = {
  renovated: "משופץ",
  standard: "סטנדרטי",
  needs_renovation: "דורש שיפוץ",
};

/** The property being valued (the user's subject apartment). */
export type Subject = {
  address: Address;
  gushHelka: GushHelka;
  area?: number;
  rooms?: number;
  floor?: number;
  askingPrice?: number; // ₪ — the price to judge against the computed value
  parking?: boolean;
  elevator?: boolean;
  condition?: PropertyCondition;
};

/**
 * Raw form/searchParam input (all strings) → coerced + validated at the trust
 * boundary before it becomes a {@link Subject}. The orchestrator owns the geo
 * resolution, so gush/helka are not part of the user input.
 */
const blankToUndef = (v: unknown) => (v === "" || v == null ? undefined : v);
const optPos = z.preprocess(blankToUndef, z.coerce.number().positive().optional());
const optInt = z.preprocess(blankToUndef, z.coerce.number().int().optional());

export const SubjectInputSchema = z.object({
  address: z.string().trim().min(1),
  area: optPos,
  rooms: optPos,
  floor: optInt, // 0 = ground floor, so not "positive"
  askingPrice: optPos,
  parking: z.coerce.boolean().optional(), // only sent when checked → never "false"
  elevator: z.coerce.boolean().optional(),
  condition: z.preprocess(blankToUndef, PropertyConditionSchema.optional()),
});
export type SubjectInput = z.infer<typeof SubjectInputSchema>;

/** How far a comparable may be from the subject: area as a fraction, rooms as a count. */
export type CompsRule = { areaTol: number; roomTol: number };

/** Where the area behind the estimate came from: typed in, or the median of the
 * block's sales with similar rooms, or of all its sales. */
export type AreaSource = "input" | "rooms" | "block";

/** Confidence tier for the valuation, driven by comparable-deal coverage. */
export type Confidence = "high" | "medium" | "low" | "insufficient";

/**
 * Deterministic statistics computed from the comparable deals. Every number here
 * is produced in lib/stats; the LLM only narrates them.
 */
export type ValuationStats = {
  sampleSize: number; // comparable deals used
  blockSampleSize: number; // all valid deals in the block
  pricePerSqmMedian: number | null; // median ₪/m² of the comparables
  pricePerSqmMean: number | null;
  pricePerSqmStdDev: number | null;
  area: number | null; // m² the estimate is for
  areaSource: AreaSource;
  estimatedValue: number | null; // area × median ₪/m² × condition factor
  conditionFactor: number; // applied condition adjustment (1 = none)
  askingPrice: number | null; // echoed from the subject, for the narrative
  // asking − estimated (₪); >0 = above fair value; null when the area was assumed
  deltaVsEstimate: number | null;
  deltaPct: number | null; // delta as a fraction of estimated value
  confidence: Confidence;
  comps: Deal[]; // the deals the stats were computed from
  compsRule: CompsRule | null; // the rule that picked them; null = every deal in the block
};
