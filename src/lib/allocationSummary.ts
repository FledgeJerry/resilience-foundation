import { labelKey } from "@/lib/labelKey";

export type LabelTotal = { key: string; label: string; matched: boolean; owedCents: number; paidCents: number; lifetimeCents: number };

type Row = { label: string; amountCents: number; paidOut: boolean; isWorker: boolean; payee: { id: string; name: string } | null };

// Totals the split ledger by payee. Rows not yet matched to a payee are grouped
// by their label; the first spelling seen is the one shown.
export function summarizeByPayee(allocations: Row[]): LabelTotal[] {
  const totals = new Map<string, LabelTotal>();
  for (const a of allocations) {
    const unnamed = a.isWorker && !a.payee;
    const label = a.payee?.name ?? (unnamed ? "Worker not named yet" : a.label.trim() || "(no label)");
    const key = a.payee?.id ?? (unnamed ? "worker" : `label:${labelKey(label)}`);
    const t = totals.get(key) ?? { key, label, matched: !!a.payee || unnamed, owedCents: 0, paidCents: 0, lifetimeCents: 0 };
    if (a.paidOut) t.paidCents += a.amountCents;
    else t.owedCents += a.amountCents;
    t.lifetimeCents += a.amountCents;
    totals.set(key, t);
  }
  return [...totals.values()].sort((a, b) => b.owedCents - a.owedCents || a.label.localeCompare(b.label));
}
