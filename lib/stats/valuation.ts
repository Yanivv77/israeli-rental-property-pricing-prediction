import type {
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

// Comparables: deals closest to the subject by area (and rooms if known).
// Widen the tolerance until we have a usable set; fall back to the whole block.
function selectComps(valid: Deal[], subject: Subject): { comps: Deal[]; rule: CompsRule | null } {
  const a = subject.area;
  if (a == null) return { comps: valid, rule: null };
  const near = ({ areaTol, roomTol }: CompsRule) =>
    valid.filter(
      (d) =>
        d.area != null &&
        Math.abs(d.area - a) / a <= areaTol &&
        (subject.rooms == null ||
          d.rooms == null ||
          Math.abs(d.rooms - subject.rooms) <= roomTol),
    );
  for (const rule of COMPS_RULES) {
    const comps = near(rule);
    if (comps.length >= MIN_COMPS) return { comps, rule };
  }
  return { comps: valid, rule: null };
}

function confidenceFor(n: number): Confidence {
  if (n >= CONFIDENCE_MIN.high) return "high";
  if (n >= CONFIDENCE_MIN.medium) return "medium";
  if (n >= CONFIDENCE_MIN.low) return "low";
  return "insufficient";
}

export function computeStats(deals: Deal[], subject: Subject): ValuationStats {
  const valid = deals.filter((d) => ppsqm(d) != null);
  const { comps, rule } = selectComps(valid, subject);

  const compPrices = comps.map(ppsqm).filter((x): x is number => x != null);
  // Rounded before use, so multiplying the figures on screen gives the estimate.
  const rawMedian = median(compPrices);
  const med = rawMedian != null ? Math.round(rawMedian) : null;
  const { mean, std } = meanStd(compPrices);

  const conditionFactor = subject.condition ? CONDITION_FACTOR[subject.condition] : 1;
  const estimatedValue =
    subject.area != null && med != null
      ? Math.round(subject.area * med * conditionFactor)
      : null;
  const askingPrice = subject.askingPrice ?? null;
  const deltaVsEstimate =
    askingPrice != null && estimatedValue != null ? askingPrice - estimatedValue : null;
  const deltaPct =
    deltaVsEstimate != null && estimatedValue ? deltaVsEstimate / estimatedValue : null;

  return {
    sampleSize: comps.length,
    blockSampleSize: valid.length,
    pricePerSqmMedian: med,
    pricePerSqmMean: mean != null ? Math.round(mean) : null,
    pricePerSqmStdDev: std != null ? Math.round(std) : null,
    estimatedValue,
    conditionFactor,
    askingPrice,
    deltaVsEstimate,
    deltaPct,
    // No sale resembles the home: a big block doesn't make that a confident estimate.
    confidence: subject.area != null && rule == null ? "insufficient" : confidenceFor(comps.length),
    comps,
    compsRule: rule,
  };
}
