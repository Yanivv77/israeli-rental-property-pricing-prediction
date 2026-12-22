import "server-only";
import { resolveValuation } from "@/lib/cache/deals-cache";
import { computeStats } from "@/lib/stats/valuation";
import { estimateRent, type RentEstimate } from "@/lib/rent/cbs";
import { explain, generateSummary } from "@/lib/ai/summary";
import { SourceError } from "@/lib/over/http";
import {
  SubjectInputSchema,
  type Deal,
  type GeoCandidate,
  type Subject,
  type SubjectInput,
  type ValuationStats,
} from "@/types/property";

/**
 * The whole flow, server-side, in one call: geocode → cache-first deals →
 * deterministic stats → Gemini narrative. Called DIRECTLY by the /report
 * Server Component — no internal HTTP hop, no client→source calls. Every outcome
 * is a typed state so the UI never sees a raw source/AI error.
 */
export type Report =
  | {
      status: "ok";
      subject: Subject;
      stats: ValuationStats;
      rent: RentEstimate;
      deals: Deal[];
      summary: string;
      summaryBy: "ai" | "code";
      source: "cache" | "live";
      fetchedAt: Date;
    }
  | { status: "ambiguous"; options: GeoCandidate[] }
  | { status: "no-match" }
  | { status: "no-data"; address: string }
  | { status: "error"; message: string };

export async function valuate(input: SubjectInput): Promise<Report> {
  const parsed = SubjectInputSchema.safeParse(input);
  if (!parsed.success) return { status: "error", message: "הקלט שהוזן אינו תקין." };
  const s = parsed.data;

  try {
    const r = await resolveValuation(s.address);
    if (r.kind === "ambiguous") return { status: "ambiguous", options: r.options };
    if (r.kind === "no-match") return { status: "no-match" };
    if (r.kind === "no-data" || r.deals.length === 0) return { status: "no-data", address: s.address };

    const subject: Subject = {
      address: r.address,
      gushHelka: { gush: r.gush, helka: r.helka, subHelka: null },
      area: s.area,
      rooms: s.rooms,
      floor: s.floor,
      askingPrice: s.askingPrice,
      parking: s.parking,
      elevator: s.elevator,
      condition: s.condition,
    };

    const stats = computeStats(r.deals, subject);
    if (stats.estimatedValue == null) return { status: "no-data", address: s.address };
    const rent = estimateRent(subject); // CBS area-average rent (deterministic)

    const sentences = explain(stats, subject, rent);
    let summary: string;
    let summaryBy: "ai" | "code" = "ai";
    try {
      summary = await generateSummary(sentences);
    } catch (err) {
      console.error("[valuate] narrative failed", err);
      summary = sentences.replaceAll("\n", " "); // AI down → the sentences stand on their own
      summaryBy = "code";
    }

    return {
      status: "ok",
      subject,
      stats,
      rent,
      deals: r.deals,
      summary,
      summaryBy,
      source: r.source,
      fetchedAt: r.fetchedAt,
    };
  } catch (err) {
    console.error("[valuate] failed", err);
    return {
      status: "error",
      message:
        err instanceof SourceError
          ? "מאגר העסקאות אינו זמין כרגע. נסו שוב מאוחר יותר."
          : "אירעה תקלה במערכת. נסו שוב מאוחר יותר.",
    };
  }
}
