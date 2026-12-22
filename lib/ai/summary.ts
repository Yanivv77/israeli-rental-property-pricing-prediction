import "server-only";
import { createHash } from "node:crypto";
import { GoogleGenAI } from "@google/genai";
import { getCachedSummary, storeSummary } from "@/lib/cache/deals-cache";
import { CBS_RENT, type RentEstimate } from "@/lib/rent/cbs";
import { FAIR_TOLERANCE } from "@/lib/stats/valuation";
import {
  CONDITION_LABELS,
  type Confidence,
  type Subject,
  type ValuationStats,
} from "@/types/property";

/**
 * The Hebrew explanation of the already-computed numbers. Code writes the
 * sentences and Gemini joins them into a paragraph — it never computes, alters,
 * or invents a value. Every figure was produced in lib/stats. Node runtime.
 */
const MODEL = process.env.GEMINI_MODEL ?? "gemini-flash-lite-latest";

const SYSTEM = `אתה עורך לשון. תקבל משפטים מוכנים שמסבירים ללקוח הערכת שווי של נכס, וכל העובדות והמספרים בהם כבר סופיים.
חבר אותם לפסקה אחת שנקראת בטבעיות. החוקים:
1. כלול את כל העובדות, ואל תוסיף עובדה, מספר, הסבר או המלצה שאינם במשפטים.
2. העתק כל מספר ואחוז בדיוק כפי שהוא. אסור לחשב.
3. הישאר קרוב לניסוח המקורי. מותר לשנות סדר, לאחד משפטים קצרים ולהוסיף מילות קישור פשוטות.
4. אסור לתאר את המחיר כהזדמנות, מציאה, כדאי או משתלם.
5. עברית פשוטה ותקינה, 3 עד 6 משפטים, בלי כותרות ובלי רשימות.`;

const nis = (n: number | null | undefined) =>
  n == null ? "לא ידוע" : "₪" + new Intl.NumberFormat("he-IL").format(Math.round(n));

const CONFIDENCE_HE: Record<Confidence, string> = {
  high: "גבוהה",
  medium: "בינונית",
  low: "נמוכה",
  insufficient: "נמוכה מאוד",
};

/**
 * The explanation as finished sentences, every figure already formatted. Gemini
 * only joins them: given loose facts it garbled Hebrew words while building the
 * sentences. The page shows them as they are when Gemini is unavailable. The
 * address stays out, since the text doesn't need it.
 */
export function explain(stats: ValuationStats, subject: Subject, rent: RentEstimate): string {
  const { deltaPct, conditionFactor } = stats;
  const percent = (fraction: number) => `${(Math.abs(fraction) * 100).toFixed(0)}%`;
  const unused = [
    subject.floor != null ? "קומה" : null,
    subject.parking ? "חניה" : null,
    subject.elevator ? "מעלית" : null,
  ].filter((x) => x != null);
  const asking = `המחיר המבוקש, ${nis(stats.askingPrice)},`;

  return [
    stats.areaSource === "input"
      ? `השווי המוערך של הנכס, בשטח ${stats.area} מ"ר, הוא ${nis(stats.estimatedValue)}.`
      : `לא הוזן שטח, ולכן ההערכה היא לנכס של ${stats.area} מ"ר, השטח החציוני של נכסים${stats.areaSource === "rooms" ? " עם מספר חדרים דומה" : ""} שנמכרו בגוש. השווי המוערך של נכס כזה הוא ${nis(stats.estimatedValue)}.`,
    (stats.compsRule
      ? `החישוב מבוסס על ${stats.sampleSize} מכירות דומות מתוך ${stats.blockSampleSize} מכירות בגוש.`
      : `לא נמצאו מספיק מכירות דומות, ולכן החישוב מבוסס על כל המכירות בגוש (${stats.blockSampleSize}).`) +
      ` המחיר החציוני בהן הוא ${nis(stats.pricePerSqmMedian)} למ"ר.`,
    conditionFactor !== 1 && subject.condition
      ? `השווי כולל ${conditionFactor > 1 ? "תוספת" : "הפחתה"} של ${percent(conditionFactor - 1)} בגלל מצב הנכס (${CONDITION_LABELS[subject.condition]}).`
      : null,
    deltaPct == null
      ? null
      : Math.abs(deltaPct) <= FAIR_TOLERANCE
        ? `${asking} תואם את השווי המוערך.`
        : `${asking} ${deltaPct > 0 ? "גבוה" : "נמוך"} ב-${percent(deltaPct)} מהשווי המוערך.`,
    `רמת הביטחון של ההערכה ${CONFIDENCE_HE[stats.confidence]}.`,
    unused.length ? `החישוב לא כולל ${new Intl.ListFormat("he").format(unused)}.` : null,
    `שכר הדירה החודשי המשוער הוא ${nis(rent.monthly)}, לפי נתוני הלמ"ס (${CBS_RENT.period}). זה ממוצע ${rent.basis === "city" ? `של ${rent.city}` : "ארצי"} לפי גודל דירה, ולא הערכה לנכס עצמו.`,
  ]
    .filter(Boolean)
    .join("\n");
}

/** Gemini's version of the sentences from {@link explain}. */
export async function generateSummary(sentences: string): Promise<string> {
  // Content-addressed cache: the narrative is deterministic (temp 0), so an
  // identical prompt reuses the stored text and makes ZERO Gemini calls.
  const cacheKey = createHash("sha1").update(`${MODEL}\n${SYSTEM}\n${sentences}`).digest("hex");
  const cached = await getCachedSummary(cacheKey);
  if (cached) return cached;

  const key = process.env.GEMINI_API_KEY;
  if (!key) throw new Error("GEMINI_API_KEY not set");

  const ai = new GoogleGenAI({ apiKey: key });
  const res = await ai.models.generateContent({
    model: MODEL,
    contents: sentences,
    config: { systemInstruction: SYSTEM, temperature: 0, maxOutputTokens: 600 },
  });

  const text = (res.text ?? "").trim();
  if (!text) throw new Error("Gemini returned empty narrative");

  await storeSummary(cacheKey, text);
  return text;
}
