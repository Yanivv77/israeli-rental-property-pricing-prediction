"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { ChevronDown, Loader2, Search } from "lucide-react";

/**
 * Collects the address + (optional) subject
 * attributes and navigates to /report with them as query params. No data
 * fetching here — the report Server Component runs the whole flow server-side.
 */
const numField = (
  name: string,
  label: string,
  placeholder: string,
  extra?: Record<string, string | number>,
) => ({ name, label, placeholder, extra });

// step="any" on the continuous fields: a fixed step also enforces validation, so
// step:1000 would silently reject a normal price like 5,200,000 and block submit.
const FIELDS = [
  numField("area", 'שטח (מ"ר)', "85", { min: 1, step: "any" }),
  numField("rooms", "חדרים", "3.5", { min: 1, step: "0.5" }),
  numField("floor", "קומה", "4", { step: 1 }),
  numField("askingPrice", "מחיר מבוקש (₪)", "2,400,000", { min: 1, step: "any" }),
];

export function ValuationForm() {
  const router = useRouter();
  const [pending, start] = useTransition();

  function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const params = new URLSearchParams();
    for (const [k, v] of fd.entries()) {
      const s = String(v).trim();
      if (s) params.set(k, s);
    }
    if (!params.get("address")) return;
    start(() => router.push(`/report?${params.toString()}`));
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-6 sm:gap-[clamp(0.625rem,1.7dvh,1.125rem)]">
      <div className="flex flex-col gap-2 sm:gap-1.5">
        <label htmlFor="address" className="text-sm font-medium">
          כתובת הנכס
        </label>
        <div className="relative">
          <Search
            className="text-muted-foreground pointer-events-none absolute top-1/2 size-5 -translate-y-1/2 start-4"
            strokeWidth={1.5}
            aria-hidden
          />
          <input
            id="address"
            name="address"
            type="text"
            required
            dir="rtl"
            autoComplete="off"
            placeholder="לדוגמה: דיזנגוף 50, תל אביב"
            className="field h-14 w-full ps-12 pe-4 text-lg sm:h-[clamp(2.5rem,5dvh,3.125rem)] sm:text-base"
          />
        </div>
      </div>

      <fieldset className="grid grid-cols-2 gap-4 sm:grid-cols-[1fr_1fr_1fr_1.35fr] sm:gap-3">
        <legend className="text-muted-foreground mb-4 text-sm leading-relaxed sm:mb-[clamp(0.375rem,1.1dvh,0.75rem)] sm:text-xs sm:leading-relaxed">
          פרטי הנכס (לא חובה). השווי מחושב לפי שטח, חדרים ומצב. בלי שטח תקבלו שווי לנכס בגודל
          אופייני לגוש. מחיר מבוקש נחוץ רק להשוואה. קומה, חניה ומעלית מופיעות רק בהסבר.
        </legend>
        {FIELDS.map((f) => (
          <div key={f.name} className="flex flex-col gap-2 sm:gap-1.5">
            <label htmlFor={f.name} className="text-sm font-medium whitespace-nowrap">
              {f.label}
            </label>
            <input
              id={f.name}
              name={f.name}
              type="number"
              inputMode="decimal"
              dir="rtl"
              placeholder={f.placeholder}
              {...f.extra}
              className="field nums h-11 w-full px-3 text-base sm:h-[clamp(2.25rem,4.3dvh,2.625rem)] sm:text-sm"
            />
          </div>
        ))}
      </fieldset>

      <div className="flex flex-col gap-6 sm:flex-row sm:items-end sm:gap-3">
        <div className="flex flex-col gap-2 sm:min-w-0 sm:flex-1 sm:gap-1.5">
          <label htmlFor="condition" className="text-sm font-medium">
            מצב הנכס (מתאים את ההערכה)
          </label>
          <div className="relative">
            <select
              id="condition"
              name="condition"
              dir="rtl"
              defaultValue=""
              className="field h-11 w-full appearance-none ps-3 pe-10 text-base sm:h-[clamp(2.25rem,4.3dvh,2.625rem)] sm:text-sm"
            >
              <option value="">לא צוין</option>
              <option value="renovated">משופץ (+8%)</option>
              <option value="standard">סטנדרטי</option>
              <option value="needs_renovation">דורש שיפוץ (−12%)</option>
            </select>
            <ChevronDown
              className="text-muted-foreground pointer-events-none absolute end-3 top-1/2 size-4 -translate-y-1/2"
              strokeWidth={1.5}
              aria-hidden
            />
          </div>
        </div>

        <div className="flex flex-wrap gap-3 sm:shrink-0 sm:gap-2.5">
          {[
            { name: "parking", label: "חניה" },
            { name: "elevator", label: "מעלית" },
          ].map((t) => (
            <label
              key={t.name}
              className="field has-checked:border-brand has-checked:bg-brand-soft has-checked:text-brand has-focus-visible:ring-ring flex h-11 cursor-pointer items-center gap-2 px-4 text-sm font-medium select-none has-focus-visible:ring-2 sm:h-[clamp(2.25rem,4.3dvh,2.625rem)]"
            >
              <input type="checkbox" name={t.name} value="1" className="accent-brand size-4 outline-none" />
              {t.label}
            </label>
          ))}
        </div>
      </div>

      <button
        type="submit"
        disabled={pending}
        className="bg-brand text-brand-foreground hover:bg-brand/90 focus-visible:outline-ring ease-ui inline-flex h-13 items-center justify-center gap-2 rounded-lg px-6 text-lg font-medium transition-[background-color,scale] duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 active:scale-[0.98] disabled:opacity-60 sm:h-[clamp(2.5rem,4.8dvh,3rem)] sm:text-base"
      >
        {pending ? (
          <>
            <Loader2 className="size-5 animate-spin" aria-hidden />
            מחשב הערכה…
          </>
        ) : (
          "חשב הערכת שווי"
        )}
      </button>
    </form>
  );
}
