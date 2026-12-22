import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils/cn";

/**
 * The site's mark: one parcel (חלקה) picked out of its block (גוש). The drawing
 * is decorative and generic, not a map of the searched address. Its middle parcel
 * lies exactly under the mark, so place this where the mark should be and clip or
 * fade the map from outside with `mapClassName`.
 */
export function Parcel({
  icon: Icon,
  className,
  mapClassName,
}: {
  icon?: LucideIcon;
  className?: string;
  mapClassName?: string;
}) {
  return (
    <span className={cn("relative inline-flex size-13 shrink-0 items-center justify-center", className)} aria-hidden>
      <span className={cn("parcel-map pointer-events-none absolute", mapClassName)} />
      {Icon && (
        <>
          <span className="absolute inset-0 -rotate-14 rounded-xs bg-current" />
          <Icon className="text-background relative size-6" strokeWidth={1.5} />
        </>
      )}
    </span>
  );
}
