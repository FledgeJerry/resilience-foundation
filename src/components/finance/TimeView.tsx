"use client";

import { useCallback, useEffect, useState } from "react";
import type { Period } from "./FinancesPanel";

type Entry = { id: string; date: string; hours: number; activity: string; notes: string | null; userId: string; user: { id: string; name: string | null; email: string } };
type Member = { user: { id: string; name: string | null; email: string } };

const ACTIVITIES = ["Making", "Shipping and fulfillment", "Selling", "Admin and bookkeeping", "Meetings", "Learning and training", "Other"];
const today = () => new Date().toISOString().slice(0, 10);
const blank = () => ({ date: today(), hours: "", activity: ACTIVITIES[0], notes: "", userId: "" });

export default function TimeView({ coopId, isOwner, readOnly = false, period, onChange }: { coopId: string; isOwner: boolean; readOnly?: boolean; period: Period; onChange: () => void }) {
  const [entries, setEntries] = useState<Entry[]>([]);
  const [members, setMembers] = useState<Member[]>([]);
  const [me, setMe] = useState<string | null>(null);
  const [form, setForm] = useState(blank());
  const [editing, setEditing] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    const res = await fetch(`/api/finance/coops/${coopId}/time?from=${period.from}&to=${period.to}`);
    if (res.ok) setEntries(await res.json());
  }, [coopId, period.from, period.to]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    if (readOnly) return;
    fetch(`/api/coops/${coopId}/members`).then(async (r) => setMembers(r.ok ? await r.json() : []));
    fetch("/api/auth/session").then(async (r) => setMe((await r.json().catch(() => null))?.user?.id ?? null));
  }, [coopId, readOnly]);

  async function save() {
    setError("");
    setBusy(true);
    try {
      const res = await fetch(editing ? `/api/finance/time/${editing}` : `/api/finance/coops/${coopId}/time`, {
        method: editing ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ date: form.date, hours: Number(form.hours), activity: form.activity, notes: form.notes, userId: form.userId || undefined }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) return setError(data?.error || "Could not save");
      setForm(blank());
      setEditing(null);
      await load();
      onChange();
    } catch {
      setError("Could not save");
    } finally {
      setBusy(false);
    }
  }

  async function remove(e: Entry) {
    if (!window.confirm(`Delete ${e.hours} hours on ${e.date.slice(0, 10)}?`)) return;
    const res = await fetch(`/api/finance/time/${e.id}`, { method: "DELETE" });
    if (!res.ok) return setError((await res.json().catch(() => null))?.error || "Could not delete");
    await load();
    onChange();
  }

  const total = entries.reduce((s, e) => s + e.hours, 0);
  const mine = (e: Entry) => !readOnly && (isOwner || e.userId === me);

  return (
    <div style={{ display: "grid", gap: "1.5rem" }}>
      {!readOnly && <div className="card">
        <p style={{ fontWeight: 600, marginBottom: "1rem" }}>{editing ? "Edit hours" : "Log your hours"}</p>
        {error && <div className="alert alert--error" style={{ marginBottom: "1rem" }}>{error}</div>}
        <div style={{ display: "flex", gap: "0.75rem", flexWrap: "wrap" }}>
          <div className="form-group" style={{ flex: 1, minWidth: "140px" }}><label>Date</label><input type="date" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} /></div>
          <div className="form-group" style={{ flex: "0 0 110px" }}><label>Hours</label><input type="text" inputMode="decimal" value={form.hours} onChange={(e) => setForm({ ...form, hours: e.target.value.replace(/[^\d.]/g, "") })} placeholder="1.5" /></div>
          <div className="form-group" style={{ flex: 1, minWidth: "160px" }}>
            <label>What was it?</label>
            <select value={form.activity} onChange={(e) => setForm({ ...form, activity: e.target.value })}>{ACTIVITIES.map((a) => <option key={a}>{a}</option>)}</select>
          </div>
          {isOwner && !editing && (
            <div className="form-group" style={{ flex: 1, minWidth: "160px" }}>
              <label>For</label>
              <select value={form.userId} onChange={(e) => setForm({ ...form, userId: e.target.value })}>
                <option value="">Me</option>
                {members.filter((m) => m.user.id !== me).map((m) => <option key={m.user.id} value={m.user.id}>{m.user.name || m.user.email}</option>)}
              </select>
            </div>
          )}
        </div>
        <div className="form-group"><label>Notes (optional)</label><input type="text" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} placeholder="e.g. printed 12 shirts" /></div>
        <div style={{ display: "flex", gap: "0.5rem" }}>
          <button className="btn btn--primary" disabled={busy} onClick={save}>{busy ? "Saving…" : editing ? "Save changes" : "Log hours"}</button>
          {editing && <button className="btn btn--ghost" onClick={() => { setEditing(null); setForm(blank()); setError(""); }}>Cancel</button>}
        </div>
      </div>}

      <div className="card">
        <p style={{ fontWeight: 600, marginBottom: "1rem" }}>Hours in this period ({total.toLocaleString()})</p>
        {entries.length === 0 ? <p style={{ color: "var(--color-text-muted)" }}>No hours logged for these dates.</p> : (
          <div style={{ overflowX: "auto" }}>
            <table className="ll-table" style={{ fontVariantNumeric: "tabular-nums" }}>
              <thead><tr><th>Date</th><th>Member</th><th>Hours</th><th>Activity</th><th>Notes</th><th></th></tr></thead>
              <tbody>
                {entries.map((e) => (
                  <tr key={e.id}>
                    <td>{e.date.slice(0, 10)}</td>
                    <td>{e.user.name || e.user.email}</td>
                    <td style={{ fontWeight: 700 }}>{e.hours}</td>
                    <td>{e.activity}</td>
                    <td>{e.notes || "—"}</td>
                    <td style={{ whiteSpace: "nowrap" }}>
                      {mine(e) && (
                        <>
                          <button className="btn btn--ghost btn--sm" onClick={() => { setEditing(e.id); setForm({ date: e.date.slice(0, 10), hours: String(e.hours), activity: e.activity, notes: e.notes ?? "", userId: "" }); window.scrollTo({ top: 0, behavior: "smooth" }); }}>Edit</button>
                          <button className="btn btn--ghost btn--sm" onClick={() => remove(e)}>Delete</button>
                        </>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
