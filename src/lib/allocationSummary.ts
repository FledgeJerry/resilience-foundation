export type LabelTotal = { label: string; owedCents: number; paidCents: number; lifetimeCents: number };

// Totals the split ledger by label. "Maeva", "maeva" and "Maeva " are the same
// person; the first spelling seen is the one shown.
export function summarizeByLabel(allocations: { label: string; amountCents: number; paidOut: boolean }[]): LabelTotal[] {
  const totals = new Map<string, LabelTotal>();
  for (const a of allocations) {
    const label = a.label.trim() || "(no label)";
    const key = label.toLowerCase();
    const t = totals.get(key) ?? { label, owedCents: 0, paidCents: 0, lifetimeCents: 0 };
    if (a.paidOut) t.paidCents += a.amountCents;
    else t.owedCents += a.amountCents;
    t.lifetimeCents += a.amountCents;
    totals.set(key, t);
  }
  return [...totals.values()].sort((a, b) => b.owedCents - a.owedCents || a.label.localeCompare(b.label));
}
