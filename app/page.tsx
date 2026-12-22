import Link from "next/link";
import { Building2 } from "lucide-react";
import { Parcel } from "@/components/parcel";
import { ValuationForm } from "@/components/valuation-form";

/**
 * Front door (the "waiter"): address + subject attributes → /report. The form
 * is the only client component; this page is a Server Component shell.
 */
export default function HomePage() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-xl flex-col justify-center gap-10 px-6 py-12">
      <header className="relative flex flex-col items-center gap-4 text-center">
        <Parcel
          icon={Building2}
          className="text-brand mb-2"
          mapClassName="opacity-45 [--map-fade:radial-gradient(ellipse_48%_60%_at_50%_46%,#000_40%,transparent_100%),radial-gradient(ellipse_380px_210px_at_50%_calc(50%+180px),transparent_70%,#000_120%)]"
        />
        <h1 className="relative text-4xl leading-tight font-semibold text-balance sm:text-5xl sm:leading-tight">
          הערכת שווי נכס
        </h1>
        <p className="text-muted-foreground relative max-w-md leading-relaxed text-balance sm:text-lg">
          הערכה לפי מכירות אמיתיות באותו גוש. קוד מחשב את המספרים, וה-AI רק מסביר אותם
          בעברית.
        </p>
        <Link href="/how-it-works" className="text-brand relative text-sm font-medium underline underline-offset-4">
          איך זה עובד ומה ההערכה לא יודעת
        </Link>
      </header>

      <section className="bg-card relative rounded-2xl border p-6 shadow-[0_1px_2px_rgb(0_0_0/0.05),0_16px_40px_-16px_rgb(0_0_0/0.12)] sm:p-8">
        <ValuationForm />
      </section>

      <p className="text-muted-foreground relative text-center text-xs leading-relaxed text-pretty">
        מקור הנתונים: עסקאות נדל&quot;ן של רשות המסים, מתוך המאגר הפתוח של{" "}
        <a
          href="https://www.over.org.il/projects/deals"
          target="_blank"
          rel="noopener noreferrer"
          className="underline underline-offset-2"
        >
          גרסאות לעם
        </a>
        . תוצאות נשמרות במטמון לפי גוש לזירוז חיפושים חוזרים.
      </p>
    </main>
  );
}
