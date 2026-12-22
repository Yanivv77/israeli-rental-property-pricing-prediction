"use client";

import {
  CartesianGrid,
  ReferenceLine,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { KEY_MARGIN, LineKey } from "./line-key";

type Point = { t: number; ppsqm: number; label: string };

const compact = (n: number) =>
  "₪" + new Intl.NumberFormat("he-IL", { notation: "compact", maximumFractionDigits: 1 }).format(n);
const month = (t: number) =>
  new Date(t).toLocaleDateString("he-IL", { month: "2-digit", year: "2-digit" });
const full = (n: number) => "₪" + new Intl.NumberFormat("he-IL").format(Math.round(n));

// Custom tooltip: read the point's own ₪/m² so the X-axis timestamp is never
// mistaken for a price (a scatter passes both axis values to the default tooltip).
function TrendTooltip({
  active,
  payload,
}: {
  active?: boolean;
  payload?: Array<{ payload: Point }>;
}) {
  if (!active || !payload?.length) return null;
  const d = payload[0].payload;
  return (
    <div
      style={{
        direction: "rtl",
        borderRadius: 12,
        border: "1px solid var(--border)",
        background: "var(--popover)",
        color: "var(--popover-foreground)",
        fontSize: 13,
        padding: "8px 12px",
      }}
    >
      <div style={{ color: "var(--muted-foreground)", marginBottom: 4 }}>
        {new Date(d.t).toLocaleDateString("he-IL", { day: "numeric", month: "long", year: "numeric" })}
      </div>
      <div>
        מחיר למ&quot;ר: <strong>{full(d.ppsqm)}</strong>
      </div>
      {d.label ? <div style={{ color: "var(--muted-foreground)" }}>{d.label}</div> : null}
    </div>
  );
}

/** ₪/m² of each block transaction over time, with the median as a reference. */
export function PriceTrend({ data, median }: { data: Point[]; median: number | null }) {
  return (
    <div className="h-72 w-full" dir="ltr">
      <ResponsiveContainer width="100%" height="100%">
        <ScatterChart margin={KEY_MARGIN}>
          <CartesianGrid stroke="var(--border)" vertical={false} />
          <XAxis
            type="number"
            dataKey="t"
            domain={["dataMin", "dataMax"]}
            padding={{ left: 12, right: 12 }}
            tickFormatter={month}
            tick={{ fontSize: 12, fill: "var(--muted-foreground)" }}
            tickLine={false}
            axisLine={false}
          />
          <YAxis
            type="number"
            dataKey="ppsqm"
            tickFormatter={compact}
            width={56}
            tick={{ fontSize: 12, fill: "var(--muted-foreground)" }}
            tickLine={false}
            axisLine={false}
          />
          {median != null && (
            <ReferenceLine
              y={median}
              stroke="var(--foreground)"
              strokeDasharray="4 4"
              label={<LineKey text={`חציון ${full(median)}`} color="var(--foreground)" dash="4 4" />}
            />
          )}
          <Tooltip cursor={{ stroke: "var(--border)" }} content={<TrendTooltip />} />
          <Scatter data={data} fill="var(--brand)" isAnimationActive={false} fillOpacity={0.6} />
        </ScatterChart>
      </ResponsiveContainer>
    </div>
  );
}
