"use client";

import { useEffect, useState } from "react";

export type Payee = { id: string; name: string; holderUserId: string | null; holderUser: { name: string | null; email: string; stripePayoutsReady: boolean } | null };
export type PayeeLabel = { label: string; payeeId: string | null; isWorker: boolean; rules: number; entries: number };
type Member = { user: { id: string; name: string | null; email: string } };

const hint = { fontSize: "0.8rem", color: "var(--color-text-muted)", marginBottom: "1rem" } as const;
const row = { display: "flex", gap: "0.5rem", flexWrap: "wrap", alignItems: "center", marginBottom: "0.5rem" } as const;
const NEW = "new";
const WORKER = "worker";

function usage({ rules, entries }: PayeeLabel) {
  return `${rules} split rule${rules === 1 ? "" : "s"}, ${entries} ledger entr${entries === 1 ? "y" : "ies"}`;
}

export default function PayeesPanel({ coopId, isOwner, payees, labels, onChange }: {
  coopId: string; isOwner: boolean; payees: Payee[]; labels: PayeeLabel[]; onChange: () => void;
}) {
  const [members, setMembers] = useState<Member[]>([]);
  const [name, setName] = useState("");
  const [holder, setHolder] = useState("");
  const [editing, setEditing] = useState<{ id: string; name: string; holder: string } | null>(null);
  const [choices, setChoices] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    fetch(`/api/coops/${coopId}/members`).then(async (r) => setMembers(r.ok ? await r.json() : []));
  }, [coopId]);

  // Returns the response body, or null after telling the user what went wrong.
  async function send(url: string, method: string, body?: object) {
    setBusy(true);
    try {
      const res = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
      const data = await res.json();
      if (!res.ok) { alert(data.error || "Something went wrong"); return null; }
      return data;
    } catch {
      alert("Something went wrong");
      return null;
    } finally {
      setBusy(false);
    }
  }

  async function addPayee() {
    if (!(await send(`/api/marketplace/coops/${coopId}/payees`, "POST", { name, holderUserId: holder || null }))) return;
    setName("");
    setHolder("");
    onChange();
  }

  async function savePayee() {
    if (!editing) return;
    if (!(await send(`/api/marketplace/payees/${editing.id}`, "PATCH", { name: editing.name, holderUserId: editing.holder || null }))) return;
    setEditing(null);
    onChange();
  }

  async function removePayee(payee: Payee) {
    if (!window.confirm(`Remove the payee ${payee.name}?`)) return;
    if (await send(`/api/marketplace/payees/${payee.id}`, "DELETE")) onChange();
  }

  async function match(item: PayeeLabel) {
    const choice = choices[item.label];
    if (!choice) return;
    if (choice === WORKER) {
      if (!window.confirm(`Treat every “${item.label}” share as the worker's? You then name the worker on each order.`)) return;
      await send(`/api/marketplace/coops/${coopId}/payees/match`, "POST", { label: item.label, toWorker: true });
      return onChange();
    }
    let toPayeeId = choice;
    if (choice === NEW) {
      const created = await send(`/api/marketplace/coops/${coopId}/payees`, "POST", { name: item.label });
      if (!created) return;
      toPayeeId = created.id;
    }
    await send(`/api/marketplace/coops/${coopId}/payees/match`, "POST", { label: item.label, toPayeeId });
    onChange();
  }

  async function unmatch(item: PayeeLabel) {
    if (item.isWorker && !window.confirm(`Stop treating “${item.label}” as the worker share? Any workers named on those orders are cleared.`)) return;
    const from = item.isWorker ? { fromWorker: true } : { fromPayeeId: item.payeeId };
    if (await send(`/api/marketplace/coops/${coopId}/payees/match`, "POST", { label: item.label, ...from })) onChange();
  }

  const unmatched = labels.filter((l) => !l.payeeId && !l.isWorker);
  // A label spelled the same as its payee needs no listing here.
  const renamed = labels.filter((l) => {
    if (l.isWorker) return l.label.toLowerCase() !== "worker";
    const payee = payees.find((p) => p.id === l.payeeId);
    return payee && payee.name.toLowerCase() !== l.label.toLowerCase();
  });

  const holderSelect = (value: string, onPick: (v: string) => void) => (
    <select aria-label="Account holder" value={value} onChange={(e) => onPick(e.target.value)} style={{ flex: 1, minWidth: "160px" }}>
      <option value="">Account holder: not set</option>
      {members.map((m) => <option key={m.user.id} value={m.user.id}>Held by {m.user.name || m.user.email}</option>)}
    </select>
  );

  return (
    <div className="card" style={{ marginBottom: "2rem" }}>
      <p style={{ fontWeight: 600, marginBottom: "0.5rem" }}>Payees</p>
      <p style={hint}>
        Everyone and everything a sale can be split to. The account holder is the co-op member who receives the money,
        who can be someone other than the payee, such as a parent for a child.
      </p>

      {payees.map((p) => editing?.id === p.id ? (
        <div key={p.id} style={row}>
          <input type="text" aria-label="Payee name" value={editing.name} onChange={(e) => setEditing({ ...editing, name: e.target.value })} style={{ flex: 1, minWidth: "160px" }} />
          {holderSelect(editing.holder, (v) => setEditing({ ...editing, holder: v }))}
          <button className="btn btn--secondary btn--sm" disabled={busy} onClick={savePayee}>Save</button>
          <button className="btn btn--ghost btn--sm" onClick={() => setEditing(null)}>Cancel</button>
        </div>
      ) : (
        <div key={p.id} style={row}>
          <span style={{ flex: 1 }}>
            <strong>{p.name}</strong>
            <span style={{ color: "var(--color-text-muted)", fontSize: "0.85rem" }}>
              {p.holderUser
                ? ` — held by ${p.holderUser.name || p.holderUser.email} (${p.holderUser.stripePayoutsReady ? "payouts ready" : "Stripe not set up yet"})`
                : " — no account holder yet"}
            </span>
          </span>
          {isOwner && (
            <>
              <button className="btn btn--ghost btn--sm" onClick={() => setEditing({ id: p.id, name: p.name, holder: p.holderUserId ?? "" })}>Edit</button>
              <button className="btn btn--ghost btn--sm" disabled={busy} onClick={() => removePayee(p)}>Remove</button>
            </>
          )}
        </div>
      ))}
      {payees.length === 0 && <p style={{ color: "var(--color-text-muted)" }}>No payees yet.</p>}

      {isOwner && (
        <div style={{ ...row, marginTop: "1rem" }}>
          <input type="text" aria-label="New payee name" placeholder="New payee name" value={name} onChange={(e) => setName(e.target.value)} style={{ flex: 1, minWidth: "160px" }} />
          {holderSelect(holder, setHolder)}
          <button className="btn btn--secondary btn--sm" disabled={busy || !name.trim()} onClick={addPayee}>Add payee</button>
        </div>
      )}

      {unmatched.length > 0 && (
        <>
          <hr className="divider" style={{ margin: "1rem 0" }} />
          <p style={{ fontWeight: 600, marginBottom: "0.5rem" }}>Labels to match</p>
          <p style={hint}>
            These were typed before payees existed. Choose who each one means.
            {!isOwner && " Only the co-op owner can do this."}
          </p>
          {unmatched.map((l) => (
            <div key={l.label} style={row}>
              <span style={{ flex: 1, minWidth: "160px" }}>
                <strong>{l.label}</strong>
                <span style={{ color: "var(--color-text-muted)", fontSize: "0.8rem" }}> — {usage(l)}</span>
              </span>
              {isOwner && (
                <>
                  <select aria-label={`Payee for ${l.label}`} value={choices[l.label] ?? ""} onChange={(e) => setChoices({ ...choices, [l.label]: e.target.value })} style={{ width: "auto" }}>
                    <option value="">Choose payee…</option>
                    <option value={WORKER}>Worker share (named per order)</option>
                    {payees.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                    {!payees.some((p) => p.name.toLowerCase() === l.label.toLowerCase()) && <option value={NEW}>+ New payee “{l.label}”</option>}
                  </select>
                  <button className="btn btn--secondary btn--sm" disabled={busy || !choices[l.label]} onClick={() => match(l)}>Match</button>
                </>
              )}
            </div>
          ))}
        </>
      )}

      {renamed.length > 0 && (
        <>
          <hr className="divider" style={{ margin: "1rem 0" }} />
          <p style={{ fontWeight: 600, marginBottom: "0.5rem" }}>Matched labels</p>
          {renamed.map((l) => (
            <div key={`${l.label}|${l.payeeId}|${l.isWorker}`} style={row}>
              <span style={{ flex: 1 }}>{l.label} → <strong>{l.isWorker ? "Worker share" : payees.find((p) => p.id === l.payeeId)?.name}</strong></span>
              {isOwner && <button className="btn btn--ghost btn--sm" disabled={busy} onClick={() => unmatch(l)}>Undo</button>}
            </div>
          ))}
        </>
      )}
    </div>
  );
}
