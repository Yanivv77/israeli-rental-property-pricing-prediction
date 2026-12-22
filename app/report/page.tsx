import Link from "next/link";
import {
  ArrowRight,
  Database,
  MapPin,
  RadioTower,
  TrendingDown,
  TrendingUp,
  Minus,
} from "lucide-react";
import { valuate, type Report } from "@/lib/valuate";
import { SubjectInputSchema, CONDITION_LABELS, type Confidence } from "@/types/property";
import { REGISTER } from "@/lib/deals/provider";
import { CBS_RENT, CITY_SIZE, RENT_BY_SIZE, type RentEstimate } from "@/lib/rent/cbs";
import { FAIR_TOLERANCE, MIN_COMPS } from "@/lib/stats/valuation";
import { PriceTrend, CompsBar } from "@/components/charts/client";
import { LinkPending } from "@/components/link-pending";

type Params = Record<string, string | string[] | undefined>;
type Ok = Extract<Report, { status: "ok" }>;

const nis = (n: number | null | undefined) =>
  n == null ? "—" : "₪" + new Intl.NumberFormat("he-IL").format(Math.round(n));
const num = (n: number) => new Intl.NumberFormat("he-IL", { maximumFractionDigits: 1 }).format(n);
const dayInIsrael = (d: Date) => d.toLocaleDateString("he-IL", { timeZone: "Asia/Jerusalem" });
const heDate = (d: Date | null) =>
  d ? new Date(d).toLocaleDateString("he-IL", { month: "short", year: "numeric" }) : "—";

const CONFIDENCE: Record<Confidence, { label: string; cls: string }> = {
  high: { label: "ביטחון גבוה", cls: "bg-success/10 text-success" },
  medium: { label: "ביטחון בינוני", cls: "bg-brand/10 text-brand" },
  low: { label: "ביטחון נמוך", cls: "bg-warning/10 text-warning" },
  insufficient: { label: "ביטחון נמוך מאוד", cls: "bg-muted text-muted-foreground" },
};

function BackLink() {
  return (
    <nav className="text-muted-foreground flex items-center justify-between text-sm">
      <Link href="/" className="hover:text-foreground inline-flex items-center gap-1 transition-colors">
        <ArrowRight className="size-4" aria-hidden />
        חזרה לחיפוש
      </Link>
      <Link href="/how-it-works" className="hover:text-foreground underline underline-offset-2 transition-colors">
        איך זה עובד
      </Link>
    </nav>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <main className="mx-auto flex min-h-dvh max-w-3xl flex-col gap-7 p-6">{children}</main>
  );
}

export default async function ReportPage({
  searchParams,
}: {
  searchParams: Promise<Params>;
}) {
  const params = await searchParams;
  const parsed = SubjectInputSchema.safeParse(params);
  if (!parsed.success) {
    return (
      <Shell>
        <BackLink />
        <StateCard title="לא הוזנה כתובת" body="חזרו לעמוד הראשי והזינו כתובת לחיפוש." />
      </Shell>
    );
  }

  const report = await valuate(parsed.data);
  return (
    <Shell>
      <BackLink />
      <Body report={report} address={parsed.data.address} params={params} />
    </Shell>
  );
}

function Body({
  report,
  address,
  params,
}: {
  report: Report;
  address: string;
  params: Params;
}) {
  if (report.status === "no-match") {
    return (
      <StateCard
        title="הכתובת לא נמצאה"
        body={`לא הצלחנו לאתר את "${address}". בדקו את האיות ונסו לכלול עיר ומספר בית.`}
      />
    );
  }
  if (report.status === "ambiguous") {
    return (
      <StateCard title="לא מצאנו בדיוק את הכתובת הזו" body="אולי התכוונתם לאחת מהכתובות האלה? לחצו עליה כדי לקבל דוח, או חזרו לחיפוש ובדקו את הרחוב, מספר הבית והעיר.">
        <ul className="mt-3 flex flex-col gap-2">
          {report.options.map((o) => (
            <li key={o.label}>
              <Link
                href={{ pathname: "/report", query: { ...params, address: o.label } }}
                className="bg-muted hover:bg-brand-soft hover:text-brand flex items-center gap-2 rounded-lg px-3 py-2 text-sm transition-colors"
              >
                <MapPin className="size-4 shrink-0" aria-hidden />
                <bdi>{o.label}</bdi>
                <LinkPending />
              </Link>
            </li>
          ))}
        </ul>
      </StateCard>
    );
  }
  if (report.status === "no-data") {
    return (
      <StateCard
        title="אין מספיק עסקאות"
        body={`מצאנו את הכתובת "${address}" אך אין מספיק עסקאות אחרונות בגוש כדי להעריך שווי באמינות.`}
      />
    );
  }
  if (report.status === "error") {
    return <StateCard title="שגיאה זמנית" body={report.message} />;
  }
  return <Result report={report} params={params} />;
}

function StateCard({
  title,
  body,
  children,
}: {
  title: string;
  body: string;
  children?: React.ReactNode;
}) {
  return (
    <section className="bg-card rounded-2xl border p-8 text-center">
      <h1 className="text-xl font-semibold">{title}</h1>
      <p className="text-muted-foreground mx-auto mt-2 max-w-md text-balance">{body}</p>
      <div className="text-start">{children}</div>
    </section>
  );
}

function Result({ report, params }: { report: Ok; params: Params }) {
  const { subject, stats, rent, deals, summary, summaryBy, source, fetchedAt } = report;
  const conf = CONFIDENCE[stats.confidence];

  // Serializable chart data (computed server-side; charts only render).
  const trend = deals
    .filter((d) => d.dealDate && d.amount && d.area)
    .map((d) => ({ t: +new Date(d.dealDate!), ppsqm: Math.round(d.amount! / d.area!), label: d.address ?? "" }))
    .sort((a, b) => a.t - b.t);
  const comps = stats.comps
    .filter((d) => d.amount && d.area)
    .map((d) => ({ label: d.address ?? "", ppsqm: Math.round(d.amount! / d.area!) }))
    .sort((a, b) => b.ppsqm - a.ppsqm)
    .slice(0, 30);
  const subjectPpsqm =
    subject.area && subject.askingPrice ? Math.round(subject.askingPrice / subject.area) : null;

  return (
    <>
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">
            <bdi>{subject.address.raw}</bdi>
          </h1>
          <p className="text-muted-foreground mt-0.5 text-sm">
            {subject.address.city && <>{subject.address.city} · </>}
            גוש <bdi className="nums font-medium">{subject.gushHelka.gush}</bdi>
            {subject.gushHelka.helka != null && (
              <>
                {" · "}חלקה <bdi className="nums font-medium">{subject.gushHelka.helka}</bdi>
              </>
            )}
          </p>
        </div>
        <SourceBadge source={source} fetchedAt={fetchedAt} />
      </header>

      <Verdict stats={stats} subject={subject} params={params} />

      <HowComputed stats={stats} subject={subject} />

      <section className="bg-card reveal rounded-2xl border p-6">
        <h2 className="mb-2 font-semibold">הסבר במילים</h2>
        <p className="leading-relaxed text-pretty whitespace-pre-line">{summary}</p>
        {summaryBy === "ai" && (
          <p className="text-muted-foreground mt-3 text-xs">
            את הפסקה כתב Gemini לפי המספרים שבדוח. הוא לא קובע את השווי ועלול לטעות בניסוח. במקרה
            של סתירה, המספרים שבדוח קובעים.
          </p>
        )}
      </section>

      <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat label='חציון ₪/מ"ר' value={nis(stats.pricePerSqmMedian)} />
        <Stat label='ממוצע ₪/מ"ר' value={nis(stats.pricePerSqmMean)} />
        <Stat label="עסקאות משוות" value={String(stats.sampleSize)} sub={`מתוך ${stats.blockSampleSize} בגוש`} />
        <Stat label="רמת ביטחון" badge={conf} />
      </section>

      <RentCard
        rent={rent}
        rooms={subject.rooms}
        estimatedValue={stats.areaSource === "input" ? stats.estimatedValue : null}
      />

      <section className="bg-card reveal rounded-2xl border p-6">
        <h2 className="mb-1 font-semibold">מחיר למ&quot;ר לאורך זמן</h2>
        <p className="text-muted-foreground mb-4 text-sm">כל נקודה היא עסקה בגוש בשנתיים האחרונות.</p>
        <PriceTrend data={trend} median={stats.pricePerSqmMedian} />
      </section>

      <section className="bg-card reveal rounded-2xl border p-6">
        <h2 className="mb-1 font-semibold">עסקאות משוות מול הנכס</h2>
        <p className="text-muted-foreground mb-4 text-sm">
          {subjectPpsqm != null
            ? "הקו הכתום הוא המחיר המבוקש למ\"ר; עמודות מתחתיו זולות ממנו."
            : "המחיר למ\"ר בכל אחת מהעסקאות המשוות, מול החציון."}
        </p>
        <CompsBar data={comps} median={stats.pricePerSqmMedian} subject={subjectPpsqm} />
      </section>

      <DealsTables deals={deals} comps={stats.comps} gush={subject.gushHelka.gush} />
    </>
  );
}

function Verdict({
  stats,
  subject,
  params,
}: {
  stats: Ok["stats"];
  subject: Ok["subject"];
  params: Params;
}) {
  const pct = stats.deltaPct;
  const assumedArea = stats.areaSource !== "input" ? stats.area : null;
  let tone = "brand";
  let Icon = Minus;
  let verdict: string | null = null; // stays null when there is no asking price to judge
  if (pct != null) {
    if (pct > FAIR_TOLERANCE) { tone = "warning"; Icon = TrendingUp; verdict = `המחיר המבוקש גבוה ב‑${(pct * 100).toFixed(0)}% מהשווי המוערך`; }
    else if (pct < -FAIR_TOLERANCE) { tone = "success"; Icon = TrendingDown; verdict = `המחיר המבוקש נמוך ב‑${(Math.abs(pct) * 100).toFixed(0)}% מהשווי המוערך`; }
    else verdict = "המחיר המבוקש תואם את השווי המוערך";
  }
  const headline =
    stats.estimatedValue != null ? nis(stats.estimatedValue) : nis(stats.pricePerSqmMedian);
  const headlineLabel =
    stats.estimatedValue == null
      ? 'חציון ₪/מ"ר בגוש'
      : assumedArea != null
        ? `שווי מוערך לנכס של ${num(assumedArea)} מ"ר`
        : "שווי מוערך";

  return (
    <section
      className={`reveal rounded-2xl border p-7 ${
        tone === "warning" ? "border-warning/30 bg-warning/5"
        : tone === "success" ? "border-success/30 bg-success/5"
        : "border-brand/30 bg-brand-soft"
      }`}
    >
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="text-muted-foreground text-sm">{headlineLabel}</p>
          <p className="nums mt-1 text-4xl font-bold tracking-tight sm:text-5xl">
            <bdi>{headline}</bdi>
          </p>
        </div>
        {verdict && (
          <span
            className={`inline-flex size-11 shrink-0 items-center justify-center rounded-full ${
              tone === "warning" ? "bg-warning/15 text-warning"
              : tone === "success" ? "bg-success/15 text-success"
              : "bg-brand/15 text-brand"
            }`}
          >
            <Icon className="size-5" aria-hidden />
          </span>
        )}
      </div>
      {verdict && (
        <p
          className={`mt-4 text-base font-medium ${
            tone === "warning" ? "text-warning" : tone === "success" ? "text-success" : "text-brand"
          }`}
        >
          {verdict}
        </p>
      )}
      {stats.askingPrice != null && (
        <p className="text-muted-foreground mt-1 text-sm">
          מחיר מבוקש: <bdi className="nums font-medium">{nis(stats.askingPrice)}</bdi>
        </p>
      )}
      {stats.conditionFactor !== 1 && subject.condition && (
        <p className="text-muted-foreground mt-1 text-sm">
          כולל התאמה למצב הנכס:{" "}
          <span className="text-foreground font-medium">{CONDITION_LABELS[subject.condition]}</span>{" "}
          (
          <bdi className="nums">
            {stats.conditionFactor > 1 ? "+" : "−"}
            {Math.abs(Math.round((stats.conditionFactor - 1) * 100))}%
          </bdi>
          )
        </p>
      )}
      {assumedArea != null && (
        <AreaForm params={params}>
          לא הוזן שטח, ולכן הנחנו {num(assumedArea)} מ&quot;ר: {typicalArea(stats.areaSource)}. הזינו את
          השטח כדי לקבל שווי לנכס עצמו{stats.askingPrice != null && " והשוואה למחיר המבוקש"}.
        </AreaForm>
      )}
    </section>
  );
}

const typicalArea = (source: Ok["stats"]["areaSource"]) =>
  source === "rooms"
    ? "השטח החציוני של נכסים עם מספר חדרים דומה שנמכרו בגוש"
    : "השטח החציוני של הנכסים שנמכרו בגוש";

/** Repeats the same search with an area. A plain GET form, so it works without JS. */
function AreaForm({ params, children }: { params: Params; children: React.ReactNode }) {
  return (
    <form action="/report" className="mt-5 border-t pt-4">
      {Object.entries(params).map(([name, value]) =>
        name !== "area" && typeof value === "string" ? (
          <input key={name} type="hidden" name={name} value={value} />
        ) : null,
      )}
      <label htmlFor="area" className="text-sm leading-relaxed">
        {children}
      </label>
      <div className="mt-3 flex gap-2">
        <input
          id="area"
          name="area"
          type="number"
          inputMode="decimal"
          min={1}
          step="any"
          required
          placeholder='שטח במ"ר'
          className="border-input bg-background focus-visible:border-brand focus-visible:ring-brand/30 nums h-11 w-36 rounded-lg border px-3 text-sm outline-none transition-colors focus-visible:ring-4"
        />
        <button
          type="submit"
          className="bg-brand text-brand-foreground hover:bg-brand/90 focus-visible:ring-brand/40 h-11 rounded-lg px-4 text-sm font-semibold transition-colors outline-none focus-visible:ring-4"
        >
          חישוב מחדש
        </button>
      </div>
    </form>
  );
}

/** The estimate as arithmetic the reader can redo from the figures shown. */
function HowComputed({
  stats,
  subject,
}: {
  stats: Ok["stats"];
  subject: Ok["subject"];
}) {
  const { rooms } = subject;
  const { area, areaSource, compsRule: rule } = stats;

  let selection: string;
  if (area != null && rule) {
    const size = `שטח של ${num(area * (1 - rule.areaTol))} עד ${num(area * (1 + rule.areaTol))} מ"ר`;
    const room =
      rooms != null
        ? ` ו-${num(Math.max(1, rooms - rule.roomTol))} עד ${num(rooms + rule.roomTol)} חדרים`
        : "";
    selection = `${stats.sampleSize} מהן דומות לנכס: ${size}${room}.`;
  } else {
    selection = `נמצאו פחות מ-${MIN_COMPS} מכירות דומות בגודל, ולכן כל המכירות בגוש נכנסו לחישוב.`;
  }

  return (
    <section className="bg-card reveal rounded-2xl border p-6">
      <h2 className="font-semibold">איך חושב השווי</h2>
      <ol className="marker:text-muted-foreground mt-3 flex list-decimal flex-col gap-2 ps-5 leading-relaxed">
        <li>
          בגוש {subject.gushHelka.gush} נמצאו {stats.blockSampleSize} מכירות של דירות ובתים בשנתיים
          האחרונות.
        </li>
        {area != null && areaSource !== "input" && (
          <li>
            לא הוזן שטח, ולכן החישוב הוא לנכס של {num(area)} מ&quot;ר. זה {typicalArea(areaSource)}.
          </li>
        )}
        <li>{selection}</li>
        <li>
          המחיר החציוני למ&quot;ר במכירות שנבחרו הוא <bdi>{nis(stats.pricePerSqmMedian)}</bdi>. חצי מהן
          נמכרו ביותר וחצי בפחות.
        </li>
        {area != null && stats.estimatedValue != null && (
          <li>
            מכפילים בשטח{stats.conditionFactor !== 1 && " ובמקדם של מצב הנכס"}:
            <bdi dir="ltr" className="nums bg-muted mt-1.5 block w-fit rounded-lg px-3 py-1.5 font-medium">
              {num(area)} × {nis(stats.pricePerSqmMedian)}
              {stats.conditionFactor !== 1 && ` × ${stats.conditionFactor}`} = {nis(stats.estimatedValue)}
            </bdi>
          </li>
        )}
      </ol>
      <p className="text-muted-foreground mt-4 text-sm">
        קומה, חניה, מעלית, נוף וגיל הבניין אינם נכנסים לחישוב.{" "}
        <Link href="/how-it-works" className="underline underline-offset-2">
          כל הכללים והמגבלות
        </Link>
      </p>
    </section>
  );
}

function RentCard({
  rent,
  rooms,
  estimatedValue,
}: {
  rent: RentEstimate;
  rooms: number | undefined;
  estimatedValue: number | null;
}) {
  const rentForSize = RENT_BY_SIZE.find((r) => r.group === rent.sizeGroup)?.rent;
  const impliedYield =
    estimatedValue && rent.monthly ? (rent.monthly * 12) / estimatedValue : null;
  return (
    <section className="bg-card reveal rounded-2xl border p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-semibold">שכר דירה חודשי משוער</h2>
          <p className="text-muted-foreground mt-0.5 max-w-md text-sm">
            {rent.basis === "city"
              ? `מבוסס על ממוצע הלמ"ס לדירת ${rent.citySizeGroup} חדרים ב${rent.city} (${nis(rent.cityRent)}), מותאם לגודל ${rent.sizeGroup} חדרים: ${nis(rent.cityRent)} × ${nis(rentForSize)} ÷ ${nis(CITY_SIZE.rent)}.`
              : `ממוצע ארצי לדירת ${rent.sizeGroup} חדרים — אין נתון עירוני בהלמ"ס לאזור זה.`}
            {rooms == null && ` לא הוזן מספר חדרים, ולכן הנחנו ${rent.sizeGroup}.`}
          </p>
        </div>
        <p className="nums text-3xl font-bold tracking-tight">
          <bdi>{nis(rent.monthly)}</bdi>
        </p>
      </div>

      {/* The data behind the number: CBS national average rent by dwelling size. */}
      <div className="mt-5 overflow-hidden rounded-xl border">
        <table className="w-full text-sm">
          <thead className="bg-muted/40 text-muted-foreground text-xs">
            <tr>
              <th className="p-2.5 text-start font-medium">גודל דירה (חדרים)</th>
              <th className="p-2.5 text-start font-medium">שכ&quot;ד חודשי ממוצע ארצי</th>
            </tr>
          </thead>
          <tbody>
            {RENT_BY_SIZE.map((r) => {
              const active = r.group === rent.sizeGroup;
              return (
                <tr key={r.group} className={`border-t ${active ? "bg-brand-soft text-brand font-semibold" : ""}`}>
                  <td className="p-2.5">
                    <bdi>{r.group}</bdi>
                    {active && <span className="text-brand"> ←</span>}
                  </td>
                  <td className="nums p-2.5">
                    <bdi>{nis(r.rent)}</bdi>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div className="text-muted-foreground mt-4 flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="max-w-md">
          מקור:{" "}
          <a
            href={CBS_RENT.sourceUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="underline underline-offset-2"
          >
            {CBS_RENT.sourceLabel}
          </a>
          , {CBS_RENT.period}. ממוצע אזורי — אינו הערכה לנכס הספציפי.
        </span>
        {impliedYield != null && (
          <span className="bg-muted text-foreground rounded-md px-2.5 py-1 font-medium whitespace-nowrap">
            תשואה ברוטו משתמעת: <bdi className="nums">{(impliedYield * 100).toFixed(1)}%</bdi>
          </span>
        )}
      </div>
    </section>
  );
}

function Stat({
  label,
  value,
  sub,
  badge,
}: {
  label: string;
  value?: string;
  sub?: string;
  badge?: { label: string; cls: string };
}) {
  return (
    <div className="bg-card rounded-xl border p-4">
      <p className="text-muted-foreground text-xs">{label}</p>
      {badge ? (
        <span className={`mt-1.5 inline-block rounded-md px-2 py-0.5 text-sm font-semibold ${badge.cls}`}>
          {badge.label}
        </span>
      ) : (
        <p className="nums mt-1 text-lg font-semibold">
          <bdi>{value}</bdi>
        </p>
      )}
      {sub && <p className="text-muted-foreground mt-0.5 text-xs">{sub}</p>}
    </div>
  );
}

function SourceBadge({ source, fetchedAt }: { source: "cache" | "live"; fetchedAt: Date }) {
  return source === "cache" ? (
    <span className="bg-brand-soft text-brand inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium">
      <Database className="size-3.5" aria-hidden />
      <span>
        נשמר אצלנו ב-<bdi>{dayInIsrael(fetchedAt)}</bdi>
      </span>
    </span>
  ) : (
    <span className="bg-muted text-muted-foreground inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium">
      <RadioTower className="size-3.5" aria-hidden />
      נשלף עכשיו מהמאגר
    </span>
  );
}

const SHOWN = 12;

type DealList = Ok["deals"];

/** Every sale we hold for the block, split by whether it entered the estimate. */
function DealsTables({ deals, comps, gush }: { deals: DealList; comps: DealList; gush: number }) {
  const used = new Set(comps.map((d) => d.id));
  const others = deals.filter((d) => !used.has(d.id));
  const latest = deals.reduce<Date | null>(
    (max, d) => (d.dealDate && (!max || d.dealDate > max) ? d.dealDate : max),
    null,
  );
  return (
    <section className="bg-card reveal overflow-hidden rounded-2xl border">
      <div className="p-6 pb-4">
        <h2 className="font-semibold">המכירות שנכנסו לחישוב ({comps.length})</h2>
        <p className="text-muted-foreground mt-1 text-sm">
          המכירה האחרונה שיש במאגר לגוש הזה היא מ<bdi>{heDate(latest)}</bdi>. המאגר עצמו נעצר
          ב-<bdi>{REGISTER.lastDeal}</bdi> (נבדק ב{REGISTER.checkedAt}), ומכירות מאוחרות יותר חסרות בו.{" "}
          <a
            href={`${REGISTER.url}?gush=${gush}`}
            target="_blank"
            rel="noopener noreferrer"
            className="underline underline-offset-2"
          >
            הנתונים המקוריים של הגוש
          </a>
        </p>
      </div>
      <DealRows deals={comps.slice(0, SHOWN)} />
      {comps.length > SHOWN && (
        <MoreDeals label={`עוד ${comps.length - SHOWN} מכירות שנכנסו לחישוב`} deals={comps.slice(SHOWN)} />
      )}
      {others.length > 0 && (
        <MoreDeals label={`${others.length} מכירות בגוש שלא נכנסו, כי השטח או מספר החדרים שונים`} deals={others} />
      )}
    </section>
  );
}

function MoreDeals({ label, deals }: { label: string; deals: DealList }) {
  return (
    <details className="border-t">
      <summary className="hover:bg-muted/40 cursor-pointer px-6 py-3 text-sm font-medium">{label}</summary>
      <DealRows deals={deals} />
    </details>
  );
}

function DealRows({ deals }: { deals: DealList }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-xs sm:text-sm">
        <thead className="text-muted-foreground bg-muted/40 text-xs">
          <tr>
            {["תאריך", "כתובת", "חדרים", "שטח", "מחיר", '₪/מ"ר'].map((h) => (
              <th key={h} className="px-1.5 py-3 sm:px-3 text-start font-medium whitespace-nowrap">{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {deals.map((d) => (
            <tr key={d.id} className="border-t">
              <td className="nums px-1.5 py-3 sm:px-3 whitespace-nowrap"><bdi>{heDate(d.dealDate)}</bdi></td>
              <td className="px-1.5 py-3 sm:px-3"><bdi>{d.address ?? "לא ידועה"}</bdi></td>
              <td className="nums px-1.5 py-3 sm:px-3"><bdi>{d.rooms ?? "—"}</bdi></td>
              <td className="nums px-1.5 py-3 sm:px-3 whitespace-nowrap"><bdi>{d.area ? `${d.area} מ"ר` : "—"}</bdi></td>
              <td className="nums px-1.5 py-3 sm:px-3 whitespace-nowrap"><bdi>{nis(d.amount)}</bdi></td>
              <td className="nums px-1.5 py-3 sm:px-3 whitespace-nowrap font-medium">
                <bdi>{d.amount && d.area ? nis(d.amount / d.area) : "—"}</bdi>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
