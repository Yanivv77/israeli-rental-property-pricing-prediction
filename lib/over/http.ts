import "server-only";
import type { z } from "zod";

/**
 * The single door to the deals/address source: the public API of "גרסאות לעם"
 * (over.org.il), an open copy of the Tax Authority's sales register. Every call
 * goes through here so one throttle and one retry policy cover them all. The
 * API needs no key and allows any use; it asks callers to cache locally and
 * limits each endpoint per minute (see docs/data-sources.md).
 */
const BASE = process.env.OVER_BASE_URL ?? "https://www.over.org.il/api";
const UA = "real-estate-valuation-app/1.0";
const MIN_GAP_MS = 350;
const TIMEOUT_MS = 15_000;
const MAX_RETRIES = 2;
const MAX_RETRY_WAIT_MS = 10_000; // a longer Retry-After outlives the page request

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// Serialize every call through one chain and space them MIN_GAP_MS apart.
let gate = Promise.resolve();
let lastAt = 0;
function throttle(): Promise<void> {
  gate = gate.then(async () => {
    const wait = MIN_GAP_MS - (Date.now() - lastAt);
    if (wait > 0) await sleep(wait);
    lastAt = Date.now();
  });
  return gate;
}

/** The source refused, failed, or answered with a shape we don't recognize. */
export class SourceError extends Error {
  override name = "SourceError";
}

type Attempt = { ok: true; body: unknown } | { ok: false; reason: string; retryInMs: number | null };

async function attemptGet(url: URL, backoffMs: number, revalidate: number): Promise<Attempt> {
  try {
    const res = await fetch(url, {
      headers: { "User-Agent": UA, Accept: "application/json" },
      signal: AbortSignal.timeout(TIMEOUT_MS),
      next: { revalidate },
    });
    if (res.ok) return { ok: true, body: await res.json() };
    // A 4xx is a decision, not a hiccup: asking again gets the same answer.
    const transient = res.status === 429 || res.status >= 500;
    const retryAfterMs = Number(res.headers.get("retry-after")) * 1000;
    return {
      ok: false,
      reason: `HTTP ${res.status}`,
      retryInMs: transient ? retryAfterMs || backoffMs : null,
    };
  } catch (err) {
    return { ok: false, reason: (err as Error).message, retryInMs: backoffMs };
  }
}

/**
 * GET `path`, validated by `schema`. Throws {@link SourceError} on failure.
 * `revalidate` (seconds) keeps the answer in Next's data cache, for lookups too
 * small to deserve a table of their own.
 */
export async function overFetch<T>(
  path: string,
  params: Record<string, string | number>,
  schema: z.ZodType<T>,
  { revalidate = 0 }: { revalidate?: number } = {},
): Promise<T> {
  const url = new URL(`${BASE}${path}`);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, String(v));

  for (let attempt = 0; ; attempt++) {
    await throttle();
    const r = await attemptGet(url, 400 * 2 ** attempt, revalidate);
    if (r.ok) {
      const parsed = schema.safeParse(r.body);
      if (parsed.success) return parsed.data;
      throw new SourceError(`${path}: unexpected response shape: ${parsed.error.message}`);
    }
    if (r.retryInMs == null || r.retryInMs > MAX_RETRY_WAIT_MS || attempt >= MAX_RETRIES) {
      throw new SourceError(`${path}: ${r.reason}`);
    }
    await sleep(r.retryInMs);
  }
}
