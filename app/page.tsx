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
    <main className="flex min-h-dvh w-full flex-col justify-center gap-10 overflow-clip px-6 py-12 sm:h-dvh sm:min-h-[540px] sm:gap-[clamp(0.625rem,2.2dvh,1.75rem)] sm:py-[clamp(0.5rem,1.8dvh,2rem)]">
      <header className="relative mx-auto flex w-full max-w-xl flex-col items-center gap-4 text-center sm:max-w-2xl sm:gap-[clamp(0.25rem,1dvh,0.75rem)]">
        <Parcel
          icon={Building2}
          className="text-brand mb-2 sm:mb-1"
          mapClassName="opacity-45 [--map-fade:radial-gradient(ellipse_48%_60%_at_50%_46%,#000_40%,transparent_100%),radial-gradient(ellipse_380px_195px_at_50%_calc(50%+155px),transparent_70%,#000_120%)]"
        />
        <h1 className="relative text-4xl leading-tight font-semibold text-balance sm:text-[clamp(1.875rem,4.4dvh,2.75rem)] sm:leading-[1.15]">
          הערכת שווי נכס
        </h1>
        <p className="text-muted-foreground relative max-w-md leading-relaxed text-balance sm:max-w-lg sm:text-[clamp(0.9375rem,1.8dvh,1.0625rem)] sm:leading-snug">
          הערכה לפי מכירות אמיתיות באותו גוש. קוד מחשב את המספרים, וה-AI רק מסביר אותם
          בעברית.
        </p>
        <Link href="/how-it-works" className="text-brand relative text-sm font-medium underline underline-offset-4">
          איך זה עובד ומה ההערכה לא יודעת
        </Link>
      </header>

      <section className="bg-card relative mx-auto w-full max-w-xl rounded-2xl border p-6 shadow-[0_1px_2px_rgb(0_0_0/0.05),0_16px_40px_-16px_rgb(0_0_0/0.12)] sm:max-w-2xl sm:px-8 sm:py-[clamp(0.875rem,2.4dvh,1.625rem)]">
        <ValuationForm />
      </section>

      <p className="text-muted-foreground relative mx-auto max-w-xl text-center text-xs leading-relaxed text-pretty sm:max-w-2xl">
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
