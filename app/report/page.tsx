import Link from "next/link";
import {
  ArrowRight,
  ChevronDown,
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
import { Parcel } from "@/components/parcel";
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
  high: { label: "ביטחון גבוה", cls: "text-success" },
  medium: { label: "ביטחון בינוני", cls: "text-brand" },
  low: { label: "ביטחון נמוך", cls: "text-warning" },
  insufficient: { label: "ביטחון נמוך מאוד", cls: "text-muted-foreground" },
};

function BackLink() {
  return (
    <nav className="text-muted-foreground flex items-center justify-between text-sm">
      <Link href="/" className="hover:text-foreground inline-flex items-center gap-2 transition-colors">
        <ArrowRight className="size-4" strokeWidth={1.5} aria-hidden />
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
    <main className="mx-auto flex min-h-dvh max-w-3xl flex-col gap-6 px-4 pt-6 pb-16 sm:px-6">{children}</main>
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
        <ul className="mt-6 flex flex-col gap-2">
          {report.options.map((o) => (
            <li key={o.label}>
              <Link
                href={{ pathname: "/report", query: { ...params, address: o.label } }}
                className="field hover:bg-brand-soft hover:text-brand flex min-h-11 items-center gap-2 px-3 py-2 text-sm"
              >
                <MapPin className="size-4 shrink-0" strokeWidth={1.5} aria-hidden />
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
    <section className="bg-card rounded-2xl border px-6 py-12 text-center sm:px-8">
      <h1 className="text-2xl font-semibold">{title}</h1>
      <p className="text-muted-foreground mx-auto mt-2 max-w-md leading-relaxed text-balance">{body}</p>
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
      <header className="mt-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl leading-tight font-semibold">
            <bdi>{subject.address.raw}</bdi>
          </h1>
          <p className="text-muted-foreground mt-1 text-sm">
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

      <section className="bg-card reveal rounded-2xl border p-5 sm:p-6">
        <h2 className="mb-2 text-lg font-semibold">הסבר במילים</h2>
        <p className="leading-relaxed text-pretty whitespace-pre-line">{summary}</p>
        {summaryBy === "ai" && (
          <p className="text-muted-foreground mt-4 text-xs leading-relaxed">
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

      <section className="bg-card reveal rounded-2xl border p-5 sm:p-6">
        <h2 className="mb-1 text-lg font-semibold">מחיר למ&quot;ר לאורך זמן</h2>
        <p className="text-muted-foreground mb-6 text-sm">כל נקודה היא עסקה בגוש בשנתיים האחרונות.</p>
        <PriceTrend data={trend} median={stats.pricePerSqmMedian} />
      </section>

      <section className="bg-card reveal rounded-2xl border p-5 sm:p-6">
        <h2 className="mb-1 text-lg font-semibold">עסקאות משוות מול הנכס</h2>
        <p className="text-muted-foreground mb-6 text-sm">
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
  let tone = "text-brand";
  let Icon = Minus;
  let verdict: string | null = null; // stays null when there is no asking price to judge
  if (pct != null) {
    if (pct > FAIR_TOLERANCE) { tone = "text-warning"; Icon = TrendingUp; verdict = `המחיר המבוקש גבוה ב‑${(pct * 100).toFixed(0)}% מהשווי המוערך`; }
    else if (pct < -FAIR_TOLERANCE) { tone = "text-success"; Icon = TrendingDown; verdict = `המחיר המבוקש נמוך ב‑${(Math.abs(pct) * 100).toFixed(0)}% מהשווי המוערך`; }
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
    <section className="dark bg-card text-foreground reveal relative isolate overflow-hidden rounded-2xl p-6 sm:p-8">
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="text-muted-foreground text-sm">{headlineLabel}</p>
          <p className="nums mt-2 text-4xl leading-none font-semibold sm:text-6xl sm:leading-none">
            <bdi>{headline}</bdi>
          </p>
        </div>
        <Parcel
          icon={verdict ? Icon : undefined}
          className={tone}
          mapClassName="text-foreground -z-10 opacity-30 [--map-fade:radial-gradient(ellipse_min(440px,60vw)_190px_at_50%_50%,#000_10%,transparent_100%)]"
        />
      </div>
      {verdict && (
        <p className={`mt-6 text-lg font-medium ${tone}`}>{verdict}</p>
      )}
      <div className={`${verdict ? "mt-2" : "mt-6"} flex flex-col gap-1 empty:hidden`}>
        {stats.askingPrice != null && (
          <p className="text-muted-foreground text-sm">
            מחיר מבוקש: <bdi className="nums font-medium">{nis(stats.askingPrice)}</bdi>
          </p>
        )}
        {stats.conditionFactor !== 1 && subject.condition && (
          <p className="text-muted-foreground text-sm">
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
      </div>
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
    <form action="/report" className="mt-6 border-t pt-6">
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
          className="field nums h-11 w-36 px-3 text-base"
        />
        <button
          type="submit"
          className="bg-brand text-brand-foreground hover:bg-brand/90 focus-visible:outline-ring ease-ui h-11 rounded-lg px-4 text-base font-medium transition-[background-color,scale] duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 active:scale-[0.98]"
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
    <section className="bg-card reveal rounded-2xl border p-5 sm:p-6">
      <h2 className="text-lg font-semibold">איך חושב השווי</h2>
      <ol className="marker:text-brand marker:font-medium mt-3 flex list-decimal flex-col gap-3 ps-5 leading-relaxed">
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
            <bdi dir="ltr" className="nums bg-brand-soft mt-3 block w-fit rounded-lg px-3 py-3 text-sm font-medium sm:px-4 sm:text-xl">
              {num(area)} × {nis(stats.pricePerSqmMedian)}
              {stats.conditionFactor !== 1 && ` × ${stats.conditionFactor}`} ={" "}
              <span className="text-brand font-semibold whitespace-nowrap">{nis(stats.estimatedValue)}</span>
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
    <section className="bg-card reveal rounded-2xl border p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">שכר דירה חודשי משוער</h2>
          <p className="text-muted-foreground mt-1 max-w-md text-sm leading-relaxed">
            {rent.basis === "city"
              ? `מבוסס על ממוצע הלמ"ס לדירת ${rent.citySizeGroup} חדרים ב${rent.city} (${nis(rent.cityRent)}), מותאם לגודל ${rent.sizeGroup} חדרים: ${nis(rent.cityRent)} × ${nis(rentForSize)} ÷ ${nis(CITY_SIZE.rent)}.`
              : `ממוצע ארצי לדירת ${rent.sizeGroup} חדרים — אין נתון עירוני בהלמ"ס לאזור זה.`}
            {rooms == null && ` לא הוזן מספר חדרים, ולכן הנחנו ${rent.sizeGroup}.`}
          </p>
        </div>
        <p className="nums text-4xl leading-none font-semibold">
          <bdi>{nis(rent.monthly)}</bdi>
        </p>
      </div>

      {/* The data behind the number: CBS national average rent by dwelling size. */}
      <div className="mt-6 overflow-hidden rounded-lg border">
        <table className="w-full text-sm">
          <thead className="bg-muted/60 text-muted-foreground text-xs">
            <tr>
              <th className="px-4 py-3 text-start font-medium">גודל דירה (חדרים)</th>
              <th className="px-4 py-3 text-start font-medium">שכ&quot;ד חודשי ממוצע ארצי</th>
            </tr>
          </thead>
          <tbody>
            {RENT_BY_SIZE.map((r) => {
              const active = r.group === rent.sizeGroup;
              return (
                <tr key={r.group} className={`border-t ${active ? "bg-brand-soft text-brand font-medium" : ""}`}>
                  <td className="px-4 py-3">
                    <bdi>{r.group}</bdi>
                    {active && <span className="text-brand"> ←</span>}
                  </td>
                  <td className="nums px-4 py-3">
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
          <span className="text-foreground text-sm font-medium whitespace-nowrap">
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
    <div className="bg-card rounded-xl border p-4 sm:p-5">
      <p className="text-muted-foreground text-xs">{label}</p>
      {badge ? (
        <p className={`mt-2 flex items-center gap-2 text-base leading-7 font-semibold ${badge.cls}`}>
          <span className="size-2 shrink-0 rounded-full bg-current" aria-hidden />
          {badge.label}
        </p>
      ) : (
        <p className="nums mt-2 text-xl leading-7 font-semibold">
          <bdi>{value}</bdi>
        </p>
      )}
      {sub && <p className="text-muted-foreground mt-1 text-xs">{sub}</p>}
    </div>
  );
}

function SourceBadge({ source, fetchedAt }: { source: "cache" | "live"; fetchedAt: Date }) {
  return source === "cache" ? (
    <span className="text-muted-foreground inline-flex items-center gap-2 text-xs">
      <Database className="size-4" strokeWidth={1.5} aria-hidden />
      <span>
        נשמר אצלנו ב-<bdi>{dayInIsrael(fetchedAt)}</bdi>
      </span>
    </span>
  ) : (
    <span className="text-muted-foreground inline-flex items-center gap-2 text-xs">
      <RadioTower className="size-4" strokeWidth={1.5} aria-hidden />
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
      <div className="p-5 pb-4 sm:p-6 sm:pb-5">
        <h2 className="text-lg font-semibold">המכירות שנכנסו לחישוב ({comps.length})</h2>
        <p className="text-muted-foreground mt-1 text-sm leading-relaxed">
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
    <details className="group border-t">
      <summary className="hover:bg-muted/60 flex cursor-pointer list-none items-center justify-between gap-4 px-5 py-4 text-sm font-medium transition-colors sm:px-6 [&::-webkit-details-marker]:hidden">
        {label}
        <ChevronDown
          className="text-muted-foreground ease-ui size-4 shrink-0 transition-transform duration-200 group-open:rotate-180"
          strokeWidth={1.5}
          aria-hidden
        />
      </summary>
      <DealRows deals={deals} />
    </details>
  );
}

function DealRows({ deals }: { deals: DealList }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-xs sm:text-sm">
        <thead className="text-muted-foreground bg-muted/60 text-xs">
          <tr>
            {["תאריך", "כתובת", "חדרים", "שטח", "מחיר", '₪/מ"ר'].map((h) => (
              <th key={h} className="px-1 py-3 text-start font-medium whitespace-nowrap first:ps-3 last:pe-3 sm:px-3 sm:first:ps-6 sm:last:pe-6">{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {deals.map((d) => (
            <tr
              key={d.id}
              className="hover:bg-muted/60 border-t transition-colors [&>td]:px-1 [&>td]:py-3 [&>td:first-child]:ps-3 [&>td:last-child]:pe-3 sm:[&>td]:px-3 sm:[&>td:first-child]:ps-6 sm:[&>td:last-child]:pe-6"
            >
              <td className="nums text-muted-foreground whitespace-nowrap"><bdi>{heDate(d.dealDate)}</bdi></td>
              <td><bdi>{d.address ?? "לא ידועה"}</bdi></td>
              <td className="nums"><bdi>{d.rooms ?? "—"}</bdi></td>
              <td className="nums whitespace-nowrap"><bdi>{d.area ? `${d.area} מ"ר` : "—"}</bdi></td>
              <td className="nums whitespace-nowrap"><bdi>{nis(d.amount)}</bdi></td>
              <td className="nums whitespace-nowrap font-medium">
                <bdi>{d.amount && d.area ? nis(d.amount / d.area) : "—"}</bdi>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
