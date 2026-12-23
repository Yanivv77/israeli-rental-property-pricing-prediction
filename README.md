# Israeli Real-Estate Valuation

Type an Israeli address and get a **sale valuation** and an **estimated monthly
rent** — each grounded in official Israeli data, computed in code, and explained in
plain Hebrew. Built with Next.js (App Router), TypeScript, Tailwind v4, Neon
Postgres, and Gemini.

**Live demo:** https://israeli-rental-property-pricing-pre.vercel.app

<a href="docs/video/how-it-works.webp"><img src="docs/video/how-it-works.webp" width="820" alt="Animation: an address is typed, the site's logo opens into a dark city block where 117 sales light up, 27 similar ones stay lit and fly into a chart, their median is ₪68,056 per m², and 80 × ₪68,056 × 1.08 gives the estimated value, ₪5,880,038, on the finished report (Hebrew)" /></a>

The whole valuation in 21 seconds, in Hebrew like the site. The sales, figures and Gemini text come from a real report. The screens
are redrawn with [Stageshow](https://github.com/benjitaylor/skills/tree/main/stageshow), and the map is a
drawing, not the real block.

> **The principle the whole app is built around:** code does all the *numbers*; the
> LLM does only the *words*. Every figure on screen is computed deterministically
> in `lib/`. Code also writes the explanation's sentences; Gemini only joins them into a
> paragraph and is forbidden from doing arithmetic.

---

## The report

One address produces an estimated value with a fair / over- / under-priced verdict,
a CBS-based monthly rent, ₪/m² charts, the comparable deals the numbers came from,
and a Hebrew explanation that cites those exact figures — plus graceful states for
*no match*, *ambiguous address*, *no data*, and *service outage*.

The report shows its work, so a reader can check it:

- **The arithmetic.** How many sales the block had, which were similar enough to use and
  why, and the multiplication itself (`80 × ₪68,056 × 1.08 = ₪5,880,038`).
- **The sales.** Every sale used is listed. Those left out are one click away, with a link
  to the block's original records.
- **The age of the data.** When it was fetched, the block's latest sale, and the date the
  source stops.
- **The AI's part.** The paragraph is labelled as written by Gemini.

<img src="docs/screenshots/report-desktop.png" width="820" alt="Valuation report" />

---

## How it works

It starts with an address. Everything else on the form is optional.

<img src="docs/screenshots/home.png" width="760" alt="Home page: the address and property form over a map of land parcels (Hebrew, right to left)" />

```
address
  → geocode        parse the text, confirm the city, look up its gush/helka
  → deals          the block's sales, from the open copy of the Tax Authority register
  → clean          homes only, join partial-share rows into whole sales, drop typos
  → fridge         Neon, cache-first
  → stats          lib/stats — median/mean ₪/m², comparables, value, delta   (deterministic)
  → rent           lib/rent — CBS area-average rent by city × size            (deterministic)
  → narrative      Gemini Flash-Lite — joins the code's sentences in Hebrew   (no math)
  → report         Server Component renders it (no internal HTTP hop)
```

Three layers, kept strictly separate:

- **UI** — `app/` routes are Server Components; only the input form, the charts and a link spinner run on the client.
- **Compute** — `lib/stats` (sale valuation) and `lib/rent` (rent), both pure and deterministic, plus `lib/ai` (narrative).
- **Data** — `lib/geo` + `lib/deals` (address + deals source) behind `lib/cache` + `lib/db` (the Neon "fridge").

### The calculation

1. Take the block's sales of whole homes from the last **2 years**.
2. Keep the similar ones: area within ±20% and rooms within ±0.5. With fewer than 3, widen to
   ±35% / ±1, then ±50% / ±1.5, then use the whole block.
3. `value = area × median ₪/m² × condition factor`. The factor is 1.08 for renovated, 1 for
   standard and 0.88 for needs renovation. These are assumptions, not derived from data.
4. Confidence counts comparables: 15+ high, 8+ medium, 3+ low, otherwise very low.

Only the address is required. Without an area, the value is for a home of the median area sold
in the block, among homes with similar rooms if rooms were given. The report says so, asks for the
area, and rates its confidence low at most. The asking price is only for comparison.

[`/how-it-works`](https://israeli-rental-property-pricing-pre.vercel.app/how-it-works)
explains this to users in Hebrew. It imports its rules from the code that applies them, so
the page can't drift from the calculation.

<img src="docs/screenshots/how-it-works.png" width="640" alt="How-it-works page (Hebrew)" />

### What it doesn't know

- **Sales after 17 September 2026.** The open register stopped there, when the Tax Authority
  put its site behind a login ([details](./docs/data-sources.md)).
- **Floor, parking, elevator, view and building age.** The form's floor, parking and elevator
  fields only reach the explanation.
- **Price changes over the two years.** Older sales are not adjusted for time.
- **Its own error rate.** It has not been measured against real sales yet.
- **Rent for a specific home.** The rent is a CBS average, not an estimate of the property.

It is a statistical estimate, not an appraisal.

### What happens to user input

The address goes to over.org.il to find the block. The property details, city and results go
to Gemini for the explanation, without the address. The address and the generated text are stored in Neon as cache.
The app asks for no name or contact details.

---

## Notable engineering decisions

**A hard boundary between math and language.** Valuation numbers are produced only
in `lib/stats`/`lib/rent`. Code writes the sentences, Gemini joins them, with a
strict "copy them verbatim, never calculate" instruction at temperature 0; the UI
renders the code-computed figures, not anything the model emits. This keeps the
output trustworthy and the model's job narrow.

**Cache-first.** The deals source is a free public service that asks integrators to
cache. Everything is stored in Neon and served cache-first, so a repeat search makes
**zero source calls and zero LLM calls**. Three tiers, each with the right invalidation strategy:

| Cache | Holds | Freshness |
|---|---|---|
| `deals` + `gush_sync` | cleaned sale deals per block | refetched after **7 days** |
| `geo_cache` | address → gush / helka / city | 180 days, and still used past that in an outage |
| `ai_summary` | the Gemini narrative | **content-addressed** — keyed by a hash of the sentences |

The narrative cache *cannot* go stale: its key is a hash of the exact sentences it
rewrites, so when deals refresh and the numbers change, the key changes and a
fresh explanation is generated automatically.

**Resilience built in.** A single throttled+retrying gateway (`lib/over/http`)
fronts every source call; it retries what is transient and fails fast on a refusal.
On an outage, the fridge serves stale-but-useful data; raw provider errors never reach the
UI — every outcome is a typed state.

**Honest data sourcing.** Israel has no per-property rent registry (the Tax
Authority records sales, not rent), so rent uses **Central Bureau of Statistics**
area averages — by city for a 3.5–4 room flat, scaled to the subject's size — and the
page shows the source, period, and a "this is an area average" caveat. Nothing is
presented as more precise than it is.

**Declarations are not sales.** The register has a row per tax declaration: a third of
a flat is listed at a third of the price but with the full area. Rows are joined back
into whole-home sales before any ₪/m² is computed, and lone partial shares are dropped.

**Type-safe boundaries.** Every external response (deals source + AI) is validated
with Zod at the boundary; untyped JSON never flows inward.

**Cheap to run.** The only marginal cost per query is the Gemini narrative. An earlier
version of the prompt, measured against the real API, took ~388 in + ~231 out tokens on
Flash-Lite ≈ **$0.00013** (about one hundredth of a cent). A repeat costs nothing.

---

## Tech stack

| | |
|---|---|
| Framework | Next.js 16 (App Router, Server Components) · React 19 |
| Language | TypeScript (strict) |
| Styling | Tailwind CSS v4 (CSS-first) · RTL Hebrew · Recharts |
| Data / cache | Neon Postgres + Drizzle ORM (our cache only) |
| Validation | Zod (shared client + server) |
| AI | Google Gemini (`@google/genai`), Flash-Lite — narrative only |
| Sources | Tax Authority sales via [over.org.il](https://www.over.org.il/projects/deals) · CBS (rent) |
| Hosting | Vercel (Node runtime) + Neon |

Pinned versions in [`STACK.md`](./STACK.md); architecture and rules in
[`ARCHITECTURE.md`](./ARCHITECTURE.md); endpoint details and caveats in
[`docs/data-sources.md`](./docs/data-sources.md).

---

## Getting started

```bash
cp .env.example .env.local    # DATABASE_URL (Neon) + GEMINI_API_KEY (Google AI Studio)
pnpm install
pnpm db:push                  # create the fridge tables
pnpm dev                      # http://localhost:3000
```

Optional env: `GEMINI_MODEL` (default `gemini-flash-lite-latest`), `OVER_BASE_URL`.

| Command | Does |
|---|---|
| `pnpm dev` / `build` / `start` | dev server / production build / serve |
| `pnpm lint` · `pnpm typecheck` | ESLint (flat config) · strict TS |
| `pnpm db:generate` · `pnpm db:push` | generate a migration · apply schema to Neon |

Vercel deploys `main` to production and every pull request to a preview. Set `DATABASE_URL` and
`GEMINI_API_KEY` there for both.

---

## Project structure

```
app/
  page.tsx                 home — address + property form
  report/page.tsx          report — Server Component, calls the orchestrator directly
  how-it-works/page.tsx    the method, limits and data use, printed from the code's own rules
components/
  valuation-form.tsx       address + property form (client)
  parcel.tsx               the site's mark: a parcel in its block
  link-pending.tsx         spinner on a clicked suggestion (client)
  charts/                  Recharts trend + comparables (client-side)
lib/
  geo/         free-text address → gush/helka
  deals/       the block's sales + cleaning
  over/http.ts shared throttle + retry for every call to the source
  cache/       cache-first fridge (deals · geo · AI summary) — the only writer of deals
  stats/       computeStats — deterministic sale valuation
  rent/        CBS area-average rent — deterministic
  ai/          Gemini narrative (explains numbers; cached; never computes)
  valuate.ts   orchestrator: address → typed report
  db/          Drizzle schema + Neon connection
types/property.ts          domain types + validation of the user's input
drizzle/                   generated SQL migrations (committed)
```

Hard rules enforced throughout: server-only data/AI layer · Zod at every external
boundary · the LLM never produces a number · Drizzle for our Neon cache only ·
RTL/Hebrew logical CSS properties only · pnpm only.
