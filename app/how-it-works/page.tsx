import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { YEARS_BACK } from "@/lib/cache/deals-cache";
import { DWELLINGS, EXEMPTION_CEILING, MAX_PPSQM, MIN_PPSQM, REGISTER } from "@/lib/deals/provider";
import { CBS_RENT, CITY_RENT, CITY_SIZE } from "@/lib/rent/cbs";
import {
  COMPS_RULES,
  CONDITION_FACTOR,
  CONFIDENCE_MIN,
  FAIR_TOLERANCE,
  MIN_COMPS,
} from "@/lib/stats/valuation";
import { CONDITION_LABELS, PropertyConditionSchema } from "@/types/property";

export const metadata: Metadata = {
  title: "איך זה עובד | הערכת שווי נכס",
  description: "מאיפה הנתונים, איך מחושב השווי, מה ה-AI עושה ומה ההערכה לא יודעת.",
};

const REPO = "https://github.com/Yanivv77/israeli-rental-property-pricing-prediction";

const nis = (n: number) => "₪" + new Intl.NumberFormat("he-IL").format(n);
const pct = (f: number) => `${Math.round(f * 100)}%`;

/**
 * Every rule and number here is imported from the code that applies it, so the
 * page and the calculation can't drift apart.
 */
export default function HowItWorksPage() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-2xl flex-col gap-10 p-6 pb-24 leading-relaxed">
      <Link
        href="/"
        className="text-muted-foreground hover:text-foreground inline-flex w-fit items-center gap-2 text-sm transition-colors"
      >
        <ArrowRight className="size-4" strokeWidth={1.5} aria-hidden />
        חזרה לחיפוש
      </Link>

      <header>
        <h1 className="text-4xl leading-tight font-semibold">איך זה עובד</h1>
        <p className="text-muted-foreground mt-4 text-lg leading-relaxed text-pretty">
          האתר מוצא מכירות של דירות דומות באותו גוש, לוקח את המחיר החציוני למ&quot;ר ומכפיל בשטח של
          הנכס. זו הערכה סטטיסטית. היא לא שומת מקרקעין ולא ייעוץ.
        </p>
      </header>

      <Section title="מאיפה המכירות">
        <p>
          מהמאגר של רשות המסים, שבו רשומות העסקאות שדווחו לה. אנחנו קוראים אותו דרך{" "}
          <Ext href={REGISTER.url}>גרסאות לעם</Ext>, מיזם עצמאי שמפרסם העתק פתוח של המאגר. האתר הזה
          אינו קשור לרשות המסים או למיזם.
        </p>
        <p>
          <strong>ההעתק נעצר ב-<bdi>{REGISTER.lastDeal}</bdi></strong> (נבדק ב{REGISTER.checkedAt}), כי
          רשות המסים חסמה את הגישה הפתוחה. מכירות מאוחרות יותר חסרות.
        </p>
      </Section>

      <Section title="אילו מכירות נכנסות">
        <List
          items={[
            `מכירות מ-${YEARS_BACK} השנים האחרונות באותו גוש.`,
            <>
              רק דירות ובתים, לפי סוג הנכס במאגר: <bdi>{[...DWELLINGS].join(", ")}</bdi>.
            </>,
            <>
              רק מכירה של נכס שלם. כשכמה מוכרים מדווחים כל אחד על חלקו, אנחנו מחברים את החלקים. חלק
              שנמכר לבד לא נכנס.
            </>,
            <>
              מכירה שפוצלה לשתי שורות סביב תקרת הפטור ממס שבח, {nis(EXEMPTION_CEILING)}, מחוברת חזרה
              למכירה אחת.
            </>,
            <>
              מחיר למ&quot;ר מתחת ל-{nis(MIN_PPSQM)} או מעל {nis(MAX_PPSQM)} נחשב טעות דיווח ונפסל.
            </>,
          ]}
        />
      </Section>

      <Section title="איך מחושב השווי">
        <p>קודם בוחרים מכירות דומות. מתחילים מהכלל הצר, ואם יש פחות מ-{MIN_COMPS} מכירות עוברים לבא:</p>
        <Table
          head={["שלב", "הפרש בשטח", "הפרש בחדרים"]}
          rows={COMPS_RULES.map((r, i) => [i + 1, `עד ${pct(r.areaTol)}`, `עד ${r.roomTol}`])}
        />
        <p>
          מכירה שלא רשום בה מספר חדרים נבדקת לפי שטח בלבד. אם גם הכלל הרחב לא מספיק, משתמשים בכל המכירות בגוש. הדוח כותב באיזה כלל
          השתמשנו ומציג את המכירות עצמן.
        </p>
        <p>
          בלי שטח אי אפשר לחשב שווי לנכס עצמו. במקרה כזה החישוב הוא לנכס בגודל אופייני: השטח החציוני
          של המכירות בגוש, או של אלה עם מספר חדרים דומה אם הזנתם חדרים ויש לפחות {MIN_COMPS} כאלה. הדוח
          כותב איזה שטח הנחנו. מחיר מבוקש לא נחוץ לחישוב, הוא משמש רק להשוואה.
        </p>
        <p className="bg-brand-soft text-brand rounded-lg px-5 py-4 text-lg font-semibold">
          שווי = שטח הנכס × המחיר החציוני למ&quot;ר × מקדם מצב
        </p>
        <Table
          head={["מצב הנכס", "מקדם"]}
          rows={PropertyConditionSchema.options.map((c) => [CONDITION_LABELS[c], CONDITION_FACTOR[c]])}
        />
        <p>
          את מקדמי המצב קבענו אנחנו כהנחה. הם לא חושבו מהמכירות, כי המאגר לא מציין מצב. מחיר מבוקש
          שרחוק עד {pct(FAIR_TOLERANCE)} מהשווי מסומן כתואם.
        </p>
      </Section>

      <Section title="מה אומרת רמת הביטחון">
        <p>היא סופרת רק כמה מכירות דומות נמצאו. היא לא מודדת כמה ההערכה מדויקת. בלי שטח היא נמוכה לכל היותר.</p>
        <Table
          head={["רמה", "מכירות דומות"]}
          rows={[
            ["גבוהה", `${CONFIDENCE_MIN.high} ומעלה`],
            ["בינונית", `${CONFIDENCE_MIN.medium} עד ${CONFIDENCE_MIN.high - 1}`],
            ["נמוכה", `${CONFIDENCE_MIN.low} עד ${CONFIDENCE_MIN.medium - 1}`],
            ["נמוכה מאוד", `פחות מ-${CONFIDENCE_MIN.low}, ולכן חושב לפי כל הגוש`],
          ]}
        />
      </Section>

      <Section title="שכר הדירה">
        <p>
          אין בישראל מאגר ציבורי של שכר דירה לכל נכס, ולכן המספר הוא ממוצע של הלמ&quot;ס ל{CBS_RENT.period}{" "}
          ולא הערכה לדירה שלכם. ל-{Object.keys(CITY_RENT).length} הערים הגדולות יש ממוצע לדירת{" "}
          {CITY_SIZE.group} חדרים, ואנחנו מתאימים אותו לגודל הדירה לפי היחס הארצי. בשאר היישובים מוצג
          הממוצע הארצי.
        </p>
        <p>
          את המספרים העתקנו מ<Ext href={CBS_RENT.readFrom}>פרסום של לוח 4.9</Ext>, כי לא מצאנו את קובץ
          המקור באתר הלמ&quot;ס.
        </p>
      </Section>

      <Section title="מה ה-AI עושה">
        <p>
          הקוד כותב משפטים עם המספרים שכבר חושבו, ו-Gemini של Google מחבר אותם לפסקה. הוא לא בוחר
          מכירות ולא קובע את השווי. הנחינו אותו להעתיק מספרים, לא לחשב ולא להמליץ, אבל הוא עלול לטעות.
          אם הוא לא זמין, מוצגים המשפטים שהקוד כתב.
        </p>
      </Section>

      <Section title="מה ההערכה לא יודעת">
        <List
          items={[
            "קומה, חניה, מעלית, מרפסת, נוף וגיל הבניין לא נכנסים לחישוב.",
            "גוש יכול לכלול רחובות שונים ובניינים שונים מאוד, ודירות נחשבות יחד עם בתים.",
            "המחירים הם אלה שדווחו לרשות המסים. מכירה בין קרובים במחיר נמוך עלולה להיכלל.",
            "מחירים מלפני שנתיים לא מותאמים לשינוי במחירי השוק מאז.",
            "עוד לא מדדנו את הטעות הממוצעת של ההערכות מול מכירות אמיתיות.",
          ]}
        />
      </Section>

      <Section title="מה קורה למידע שהזנתם">
        <List
          items={[
            "הכתובת נשלחת לגרסאות לעם כדי למצוא את הגוש.",
            "פרטי הנכס, העיר ותוצאות החישוב נשלחים ל-Gemini כדי לכתוב את ההסבר. הכתובת עצמה לא נשלחת אליו.",
            "הכתובת, הגוש, המכירות וההסבר נשמרים במסד הנתונים שלנו, כדי שחיפוש חוזר יהיה מהיר. מכירות נשלפות שוב אחרי שבוע.",
            "האתר לא מבקש שם, טלפון או דוא\"ל.",
          ]}
        />
      </Section>

      <Section title="לבדוק בעצמכם">
        <p>
          בכל דוח יש קישור לנתונים המקוריים של הגוש. גם <Ext href={REPO}>הקוד של האתר</Ext> פתוח, והכללים
          בעמוד הזה נלקחים ישירות ממנו.
        </p>
      </Section>
    </main>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-4 border-t pt-10">
      <h2 className="text-2xl leading-tight font-semibold">{title}</h2>
      {children}
    </section>
  );
}

function Ext({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className="text-brand underline underline-offset-2">
      {children}
    </a>
  );
}

function List({ items }: { items: React.ReactNode[] }) {
  return (
    <ul className="marker:text-muted-foreground flex list-disc flex-col gap-2 ps-5">
      {items.map((item, i) => (
        <li key={i}>{item}</li>
      ))}
    </ul>
  );
}

function Table({ head, rows }: { head: string[]; rows: (string | number)[][] }) {
  return (
    <div className="bg-card overflow-hidden rounded-lg border">
      <table className="w-full text-sm">
        <thead className="bg-muted/60 text-muted-foreground text-xs">
          <tr>
            {head.map((h) => (
              <th key={h} className="px-4 py-3 text-start font-medium">{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row[0]} className="border-t">
              {row.map((cell, i) => (
                <td key={i} className="nums px-4 py-3">{cell}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
