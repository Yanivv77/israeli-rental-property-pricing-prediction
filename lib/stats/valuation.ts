import type {
  AreaSource,
  CompsRule,
  Confidence,
  Deal,
  PropertyCondition,
  Subject,
  ValuationStats,
} from "@/types/property";

/**
 * Deterministic valuation statistics. Pure function: same inputs → same
 * outputs, no I/O. This is the ONLY place fair-value numbers are produced — the
 * LLM never does math. `deals` is the cleaned block sample (all same gush).
 *
 * The exported rules are also what /how-it-works prints, so the page can't
 * describe a different calculation from the one that runs.
 */

/** How close a sale must be to count as comparable, strictest first. */
export const COMPS_RULES: CompsRule[] = [
  { areaTol: 0.2, roomTol: 0.5 },
  { areaTol: 0.35, roomTol: 1 },
  { areaTol: 0.5, roomTol: 1.5 },
];
export const MIN_COMPS = 3;

/** Fewest comparables for each confidence tier. */
export const CONFIDENCE_MIN = { high: 15, medium: 8, low: MIN_COMPS } as const;

/** Asking prices within this fraction of the estimate count as fair. */
export const FAIR_TOLERANCE = 0.07;

// User-set condition adjustment. The sale comps can't see building condition, so
// this is an explicit factor chosen by us, not derived from data.
export const CONDITION_FACTOR: Record<PropertyCondition, number> = {
  renovated: 1.08,
  standard: 1.0,
  needs_renovation: 0.88,
};

const ppsqm = (d: Deal): number | null =>
  d.amount != null && d.amount > 0 && d.area != null && d.area > 0 ? d.amount / d.area : null;

function median(xs: number[]): number | null {
  if (xs.length === 0) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

function meanStd(xs: number[]): { mean: number | null; std: number | null } {
  if (xs.length === 0) return { mean: null, std: null };
  const mean = xs.reduce((a, b) => a + b, 0) / xs.length;
  if (xs.length < 2) return { mean, std: null };
  const variance = xs.reduce((a, b) => a + (b - mean) ** 2, 0) / (xs.length - 1);
  return { mean, std: Math.sqrt(variance) };
}

// Without an area there is nothing to multiply, so the estimate is for a home of
// typical size: the median area sold in the block, among homes with similar
// rooms when there are enough of them.
function areaFor(valid: Deal[], subject: Subject): { area: number | null; areaSource: AreaSource } {
  const { area, rooms } = subject;
  if (area != null) return { area, areaSource: "input" };
  const similar =
    rooms != null
      ? valid.filter((d) => d.rooms != null && Math.abs(d.rooms - rooms) <= COMPS_RULES[0].roomTol)
      : [];
  const byRooms = similar.length >= MIN_COMPS;
  const typical = median((byRooms ? similar : valid).flatMap((d) => d.area ?? []));
  return {
    area: typical != null ? Math.round(typical) : null,
    areaSource: byRooms ? "rooms" : "block",
  };
}

// Comparables: deals closest to the subject by area (and rooms if known).
// Widen the tolerance until we have a usable set; fall back to the whole block.
function selectComps(
  valid: Deal[],
  a: number | null,
  rooms: number | undefined,
): { comps: Deal[]; rule: CompsRule | null } {
  if (a == null) return { comps: valid, rule: null };
  const near = ({ areaTol, roomTol }: CompsRule) =>
    valid.filter(
      (d) =>
        d.area != null &&
        Math.abs(d.area - a) / a <= areaTol &&
        (rooms == null || d.rooms == null || Math.abs(d.rooms - rooms) <= roomTol),
    );
  for (const rule of COMPS_RULES) {
    const comps = near(rule);
    if (comps.length >= MIN_COMPS) return { comps, rule };
  }
  return { comps: valid, rule: null };
}

function confidenceFor(n: number, rule: CompsRule | null, areaSource: AreaSource): Confidence {
  // No sale resembles the home: a big block doesn't make that a confident estimate.
  if (rule == null) return "insufficient";
  // The size is a guess, however many sales match it.
  if (areaSource !== "input") return "low";
  if (n >= CONFIDENCE_MIN.high) return "high";
  if (n >= CONFIDENCE_MIN.medium) return "medium";
  if (n >= CONFIDENCE_MIN.low) return "low";
  return "insufficient";
}

export function computeStats(deals: Deal[], subject: Subject): ValuationStats {
  const valid = deals.filter((d) => ppsqm(d) != null);
  const { area, areaSource } = areaFor(valid, subject);
  const { comps, rule } = selectComps(valid, area, subject.rooms);

  const compPrices = comps.map(ppsqm).filter((x): x is number => x != null);
  // Rounded before use, so multiplying the figures on screen gives the estimate.
  const rawMedian = median(compPrices);
  const med = rawMedian != null ? Math.round(rawMedian) : null;
  const { mean, std } = meanStd(compPrices);

  const conditionFactor = subject.condition ? CONDITION_FACTOR[subject.condition] : 1;
  const estimatedValue =
    area != null && med != null ? Math.round(area * med * conditionFactor) : null;
  const askingPrice = subject.askingPrice ?? null;
  // An asking price is for this home, so it is not judged against a typical one.
  const deltaVsEstimate =
    askingPrice != null && estimatedValue != null && areaSource === "input"
      ? askingPrice - estimatedValue
      : null;
  const deltaPct =
    deltaVsEstimate != null && estimatedValue ? deltaVsEstimate / estimatedValue : null;

  return {
    sampleSize: comps.length,
    blockSampleSize: valid.length,
    pricePerSqmMedian: med,
    pricePerSqmMean: mean != null ? Math.round(mean) : null,
    pricePerSqmStdDev: std != null ? Math.round(std) : null,
    area,
    areaSource,
    estimatedValue,
    conditionFactor,
    askingPrice,
    deltaVsEstimate,
    deltaPct,
    confidence: confidenceFor(comps.length, rule, areaSource),
    comps,
    compsRule: rule,
  };
}
