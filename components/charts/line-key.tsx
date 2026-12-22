/** Plot margin that leaves room for a {@link LineKey} row. */
export const KEY_MARGIN = { top: 32, right: 12, bottom: 4, left: 4 };

/**
 * Names a reference line above the plot, as the line's `label`. On the line
 * itself the text would cover data. `slot` counts keys from the right.
 */
export function LineKey({
  text,
  color,
  dash,
  slot = 0,
  viewBox,
}: {
  text: string;
  color: string;
  dash?: string;
  slot?: number;
  viewBox?: { x: number; width: number }; // passed in by Recharts
}) {
  if (!viewBox) return null;
  const end = viewBox.x + viewBox.width - slot * 132;
  return (
    <g>
      <line x1={end - 20} x2={end} y1={10} y2={10} stroke={color} strokeWidth={dash ? 1 : 2} strokeDasharray={dash} />
      <text x={end - 28} y={14} textAnchor="end" fontSize={12} fontWeight={500} fill={color}>
        {text}
      </text>
    </g>
  );
}
