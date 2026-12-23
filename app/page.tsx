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
    <main className="fit-screen relative isolate flex min-h-dvh w-full flex-col justify-center gap-10 overflow-clip px-6 py-12 sm:h-dvh sm:min-h-[540px] sm:justify-evenly sm:gap-3 sm:py-3 short:[--fit-height:640]">
      <header className="clearing wide:before:hidden mx-auto flex w-full max-w-xl flex-col items-center gap-4 text-center [--clearing-inset:4.75rem_-0.5rem_-0.5rem] sm:max-w-lg short:max-w-2xl sm:gap-1.5 sm:[--clearing-inset:calc(var(--spacing)*14)_0_0]">
        <Parcel
          icon={Building2}
          className="text-brand mb-2 sm:mb-1 wide:[&>span]:rotate-0"
          mapClassName="-z-20 h-[300lvh] w-screen opacity-40 wide:opacity-55 wide:[--map-fade:initial] wide:[--map-image:url(/parcel-map-open.svg)] wide:[--map-tile:calc(var(--u)*3168)] wide:short:[--map-tile:calc(var(--u)*3860)] [--map-fade:linear-gradient(to_right,#000,rgb(0_0_0/0.25)_calc(50%-var(--spacing)*85),rgb(0_0_0/0.25)_calc(50%+var(--spacing)*85),#000),radial-gradient(circle_calc(var(--spacing)*30),#000,transparent)]"
        />
        <h1 className="text-4xl leading-tight font-semibold text-balance sm:leading-[1.15]">
          הערכת שווי נכס
        </h1>
        <p className="text-muted-foreground max-w-md leading-relaxed text-balance sm:w-108 sm:max-w-none sm:text-base sm:leading-snug">
          הערכה לפי מכירות אמיתיות באותו גוש. קוד מחשב את המספרים, וה-AI רק מסביר אותם
          בעברית.
        </p>
        <Link href="/how-it-works" className="text-brand text-sm font-medium underline underline-offset-4">
          איך זה עובד ומה ההערכה לא יודעת
        </Link>
      </header>

      <section className="bg-card relative mx-auto w-full max-w-xl rounded-2xl border p-6 shadow-[0_1px_2px_rgb(0_0_0/0.05),0_16px_40px_-16px_rgb(0_0_0/0.12)] sm:flex sm:max-h-140 sm:max-w-lg short:max-w-2xl sm:flex-1 sm:flex-col sm:px-8 sm:py-5">
        <ValuationForm />
      </section>

      <p className="text-muted-foreground clearing wide:before:hidden mx-auto max-w-xl [--clearing-inset:-0.25rem_0] text-center text-xs leading-relaxed text-pretty sm:max-w-lg short:max-w-2xl">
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
