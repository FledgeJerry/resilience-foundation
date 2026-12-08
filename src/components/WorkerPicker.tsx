"use client";

import { useState } from "react";
import type { Payee } from "@/components/PayeesPanel";

type Line = { payeeId: string; quantity: string };

// Who made the shirts on one order. One line for a single worker; more when
// different workers made different units.
export default function WorkerPicker({ quantity, initial, payees, saveLabel, onSave, onCancel }: {
  quantity: number;
  initial: { payeeId: string; quantity: number }[];
  payees: Payee[];
  saveLabel: string;
  onSave: (workers: { payeeId: string; quantity: number }[]) => Promise<void>;
  onCancel: () => void;
}) {
  const [lines, setLines] = useState<Line[]>(
    initial.length ? initial.map((w) => ({ payeeId: w.payeeId, quantity: String(w.quantity) })) : [{ payeeId: "", quantity: String(quantity) }],
  );
  const [busy, setBusy] = useState(false);
  const set = (i: number, change: Partial<Line>) => setLines((all) => all.map((l, j) => (j === i ? { ...l, ...change } : l)));

  async function save() {
    setBusy(true);
    await onSave(lines.filter((l) => l.payeeId).map((l) => ({ payeeId: l.payeeId, quantity: Number(l.quantity) || 0 })));
    setBusy(false);
  }

  return (
    <div style={{ minWidth: "220px" }}>
      {lines.map((line, i) => (
        <div key={i} style={{ display: "flex", gap: "0.4rem", marginBottom: "0.4rem" }}>
          {quantity > 1 && (
            <input type="text" inputMode="numeric" pattern="[0-9]*" aria-label="Units made" value={line.quantity} onFocus={(e) => e.target.select()}
              onChange={(e) => set(i, { quantity: e.target.value.replace(/\D/g, "") })} style={{ width: "56px" }} />
          )}
          <select aria-label="Worker" value={line.payeeId} onChange={(e) => set(i, { payeeId: e.target.value })} style={{ flex: 1, minWidth: 0 }}>
            <option value="">Worker not known yet</option>
            {payees.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </div>
      ))}
      <div style={{ display: "flex", gap: "0.4rem", flexWrap: "wrap" }}>
        <button className="btn btn--secondary btn--sm" disabled={busy} onClick={save}>{busy ? "Saving…" : saveLabel}</button>
        <button className="btn btn--ghost btn--sm" onClick={onCancel}>Cancel</button>
        {lines.length < quantity && (
          <button className="btn btn--ghost btn--sm" onClick={() => setLines((all) => [...all.map((l, i) => (i === 0 && all.length === 1 ? { ...l, quantity: String(quantity - 1) } : l)), { payeeId: "", quantity: "1" }])}>
            + Another worker
          </button>
        )}
      </div>
      {payees.length === 0 && <p style={{ fontSize: "0.75rem", color: "var(--color-text-muted)" }}>Add workers as payees in the Payouts tab first.</p>}
    </div>
  );
}
