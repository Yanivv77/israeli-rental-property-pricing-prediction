const shekels = new Intl.NumberFormat("he-IL", { maximumFractionDigits: 0 });
const compactShekels = new Intl.NumberFormat("he-IL", {
  notation: "compact",
  maximumFractionDigits: 1,
});

/** ₪ with thousands separators, no agorot. */
export const nis = (n: number | null | undefined) => (n == null ? "—" : `₪${shekels.format(n)}`);

/** Short form for chart axes. */
export const nisCompact = (n: number) => `₪${compactShekels.format(n)}`;
