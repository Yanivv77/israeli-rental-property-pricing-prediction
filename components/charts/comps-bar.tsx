"use client";

import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { KEY_MARGIN, LineKey } from "./line-key";

type CompPoint = { label: string; ppsqm: number };

const compact = (n: number) =>
  "₪" + new Intl.NumberFormat("he-IL", { notation: "compact", maximumFractionDigits: 1 }).format(n);
const full = (n: number) => "₪" + new Intl.NumberFormat("he-IL").format(Math.round(n));

/**
 * ₪/m² of each comparable deal, with the median (the estimate basis) and the
 * subject's asking ₪/m² as reference lines — bars above the asking line are
 * cheaper than what's being asked.
 */
export function CompsBar({
  data,
  median,
  subject,
}: {
  data: CompPoint[];
  median: number | null;
  subject: number | null;
}) {
  return (
    <div className="h-72 w-full" dir="ltr">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={KEY_MARGIN}>
          <CartesianGrid stroke="var(--border)" vertical={false} />
          <XAxis dataKey="label" tick={false} stroke="var(--border)" height={6} />
          <YAxis
            tickFormatter={compact}
            width={56}
            tick={{ fontSize: 12, fill: "var(--muted-foreground)" }}
            axisLine={false}
            tickLine={false}
          />
          <Tooltip
            cursor={{ fill: "var(--muted)" }}
            contentStyle={{
              direction: "rtl",
              borderRadius: 12,
              border: "1px solid var(--border)",
              background: "var(--popover)",
              color: "var(--popover-foreground)",
              fontSize: 13,
            }}
            formatter={(v) => [full(Number(v)), 'מחיר למ"ר']}
          />
          <Bar dataKey="ppsqm" radius={[3, 3, 0, 0]} isAnimationActive={false}>
            {data.map((d, i) => (
              <Cell
                key={i}
                fill={subject != null && d.ppsqm > subject ? "var(--chart-quiet)" : "var(--brand)"}
              />
            ))}
          </Bar>
          {median != null && (
            <ReferenceLine
              y={median}
              stroke="var(--foreground)"
              strokeDasharray="4 4"
              label={<LineKey text={`חציון ${full(median)}`} color="var(--foreground)" dash="4 4" />}
            />
          )}
          {subject != null && (
            <ReferenceLine
              y={subject}
              stroke="var(--warning)"
              strokeWidth={2}
              label={<LineKey text={`מבוקש ${full(subject)}`} color="var(--warning)" slot={1} />}
            />
          )}
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
