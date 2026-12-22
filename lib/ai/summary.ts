import "server-only";
import { createHash } from "node:crypto";
import { GoogleGenAI } from "@google/genai";
import { getCachedSummary, storeSummary } from "@/lib/cache/deals-cache";
import { CBS_RENT, type RentEstimate } from "@/lib/rent/cbs";
import { FAIR_TOLERANCE } from "@/lib/stats/valuation";
import { CONDITION_LABELS, type Subject, type ValuationStats } from "@/types/property";

/**
 * Gemini writes a human Hebrew explanation of the already-computed numbers.
 * The model only narrates `stats` — it never computes, alters, or invents a
 * value, and never decides which deals are relevant. Every figure it sees was
 * produced in lib/stats. Node runtime.
 */
const MODEL = process.env.GEMINI_MODEL ?? "gemini-flash-lite-latest";

const SYSTEM = `אתה אנליסט נדל"ן ישראלי שמסביר ללקוח הערכת שווי שכבר חושבה במלואה.
חוקי ברזל — אין לעבור עליהם בשום מצב:
1. אסור לבצע חישוב כלשהו: לא חיבור, לא חיסור, לא כפל, לא חילוק ולא חישוב אחוזים. כל המספרים והאחוזים כבר חושבו עבורך.
2. כשאתה מזכיר מספר או אחוז — העתק אותו מילה במילה מהנתונים שסופקו. אסור לכתוב מספר או אחוז שאינו מופיע ברשימה.
3. תפקידך להסביר במילים בלבד מה השווי המוערך ומה רמת הביטחון של ההערכה. אם מופיעה ברשימה "מסקנת המערכת", הסבר גם איך המחיר המבוקש ביחס לשווי המוערך. אם היא לא מופיעה, אל תשווה למחיר מבוקש ואל תזכיר שהוא חסר. חניה, מעלית וקומה לא נכללו בחישוב: אם צוינו, כתוב שהן לא נכללו.
4. הזכר במשפט אחד את שכר הדירה החודשי המשוער (נתון הלמ"ס) — זהו ממוצע אזורי, לא הערכה לנכס הספציפי.
5. אסור להמליץ לקנות, למכור או לנהל משא ומתן, ואסור לתאר את המחיר כהזדמנות, מציאה, כדאי או משתלם. כתוב רק אם המחיר המבוקש גבוה, נמוך או תואם ביחס לשווי המוערך.
6. קרא לנכס "הנכס" בלבד. אל תכתוב כתובת, רחוב, שכונה או מספר גוש.
7. 3 עד 5 משפטים בעברית. בלי כותרות, בלי רשימות, בלי תגיות. טון מקצועי, מאוזן וברור.`;

const nis = (n: number | null | undefined) =>
  n == null ? "לא ידוע" : "₪" + new Intl.NumberFormat("he-IL").format(Math.round(n));

const CONFIDENCE_HE: Record<string, string> = {
  high: "גבוהה",
  medium: "בינונית",
  low: "נמוכה",
  insufficient: "נמוכה מאוד (מדגם קטן)",
};

// Every number the model is allowed to use, pre-formatted as the exact string
// to copy. No formulas are shown — a formula would invite the model to redo the
// math (which it must never do). The address stays out: the text doesn't need it,
// and the model garbled the words around it.
function facts(stats: ValuationStats, subject: Subject, rent: RentEstimate): string {
  const assumed = stats.areaSource !== "input";
  const dir =
    stats.deltaPct == null
      ? null
      : stats.deltaPct > FAIR_TOLERANCE
        ? "גבוה מהשווי המוערך"
        : stats.deltaPct < -FAIR_TOLERANCE
          ? "נמוך מהשווי המוערך"
          : "תואם את השווי המוערך";
  return [
    assumed
      ? `שטח: לא צוין. ההערכה היא לנכס של ${stats.area} מ"ר, השטח החציוני של נכסים${stats.areaSource === "rooms" ? " עם מספר חדרים דומה" : ""} שנמכרו בגוש. חובה לציין זאת`
      : `שטח: ${stats.area} מ"ר`,
    subject.rooms != null ? `חדרים: ${subject.rooms}` : null,
    subject.floor != null ? `קומה: ${subject.floor}` : null,
    subject.parking ? "חניה: יש" : null,
    subject.elevator ? "מעלית: יש" : null,
    stats.deltaPct != null ? `מחיר מבוקש: ${nis(stats.askingPrice)}` : null,
    `מחיר חציוני למ"ר בגוש: ${nis(stats.pricePerSqmMedian)}`,
    `שווי מוערך${assumed ? ` לנכס של ${stats.area} מ"ר` : " לנכס"}: ${nis(stats.estimatedValue)}`,
    stats.conditionFactor !== 1 && subject.condition
      ? `כולל התאמה למצב הנכס (${CONDITION_LABELS[subject.condition]}): ${stats.conditionFactor > 1 ? "+" : "−"}${Math.abs(Math.round((stats.conditionFactor - 1) * 100))}%`
      : null,
    stats.deltaPct != null
      ? `אחוז הפער בין המבוקש למוערך: ${(stats.deltaPct * 100).toFixed(1)}%`
      : null,
    dir ? `מסקנת המערכת: המחיר המבוקש ${dir}` : null,
    `מספר עסקאות משוות: ${stats.sampleSize}`,
    `מספר עסקאות בגוש: ${stats.blockSampleSize}`,
    `רמת ביטחון: ${CONFIDENCE_HE[stats.confidence] ?? stats.confidence}`,
    `שכר דירה חודשי משוער (הלמ"ס, ${CBS_RENT.period}): ${nis(rent.monthly)}` +
      (rent.basis === "city" ? ` (ממוצע ${rent.city})` : " (ממוצע ארצי לפי גודל)"),
  ]
    .filter(Boolean)
    .join("\n");
}

export async function generateSummary(
  stats: ValuationStats,
  subject: Subject,
  rent: RentEstimate,
): Promise<string> {
  const question =
    stats.deltaPct != null ? "איך המחיר המבוקש ביחס לשווי המוערך?" : "מה השווי המוערך ועל מה הוא מבוסס?";
  const prompt = `הנתונים שכבר חושבו (השתמש אך ורק במספרים האלה, כפי שהם):\n${facts(stats, subject, rent)}\n\nכתוב הסבר קצר בעברית: ${question} הסבר במילים, בלי לחשב מספרים חדשים.`;

  // Content-addressed cache: the narrative is deterministic (temp 0), so an
  // identical prompt reuses the stored text and makes ZERO Gemini calls.
  const cacheKey = createHash("sha1").update(`${MODEL}\n${SYSTEM}\n${prompt}`).digest("hex");
  const cached = await getCachedSummary(cacheKey);
  if (cached) return cached;

  const key = process.env.GEMINI_API_KEY;
  if (!key) throw new Error("GEMINI_API_KEY not set");

  const ai = new GoogleGenAI({ apiKey: key });
  const res = await ai.models.generateContent({
    model: MODEL,
    contents: prompt,
    config: { systemInstruction: SYSTEM, temperature: 0, maxOutputTokens: 400 },
  });

  const text = (res.text ?? "").trim();
  if (!text) throw new Error("Gemini returned empty narrative");

  await storeSummary(cacheKey, text);
  return text;
}
