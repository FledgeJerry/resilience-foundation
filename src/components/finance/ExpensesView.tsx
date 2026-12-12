"use client";

import { useCallback, useEffect, useState } from "react";
import { dollars, type ListingOption, type Period } from "./FinancesPanel";

type Expense = {
  id: string; date: string; amountCents: number; category: string; vendor: string | null; description: string | null;
  receiptUrl: string | null; listingId: string | null; planetTag: string | null; planetQty: number | null; planetUnit: string | null;
  source: string; listing: { title: string } | null; createdBy: { name: string | null; email: string } | null;
};

const CATEGORIES = ["Materials", "Supplies", "Equipment", "Shipping and postage", "Software and fees", "Space and utilities", "Marketing", "Professional services", "Other", "Needs category", "Postage wallet top-up"];
const TAGS: [string, string][] = [["", "Not tagged"], ["LOCAL", "Local"], ["RECYCLED", "Recycled / secondhand"], ["NEW", "New"], ["SHIPPED_FAR", "Shipped from far"]];
const today = () => new Date().toISOString().slice(0, 10);
const blank = () => ({ date: today(), amount: "", category: CATEGORIES[0], vendor: "", description: "", listingId: "", planetTag: "", planetQty: "", planetUnit: "", receiptUrl: "" });

export default function ExpensesView({ coopId, isOwner, readOnly = false, period, listings, onChange }: {
  coopId: string; isOwner: boolean; readOnly?: boolean; period: Period; listings: ListingOption[]; onChange: () => void;
}) {
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [form, setForm] = useState(blank());
  const [editing, setEditing] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [importMsg, setImportMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const load = useCallback(async () => {
    const res = await fetch(`/api/finance/coops/${coopId}/expenses?from=${period.from}&to=${period.to}`);
    if (res.ok) setExpenses(await res.json());
  }, [coopId, period.from, period.to]);
  useEffect(() => { load(); }, [load]);

  async function uploadReceipt(file: File) {
    setBusy(true);
    setError("");
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("coopId", coopId);
      const res = await fetch("/api/marketplace/upload", { method: "POST", body: fd });
      const data = await res.json().catch(() => null);
      if (!res.ok) return setError(data?.error || "Upload failed (photos only: jpg, png, webp)");
      setForm((f) => ({ ...f, receiptUrl: data.url }));
    } catch {
      setError("Upload failed");
    } finally {
      setBusy(false);
    }
  }

  async function save() {
    setError("");
    const amountCents = Math.round(Number(form.amount.replace(/[$,]/g, "")) * 100);
    setBusy(true);
    try {
      const res = await fetch(editing ? `/api/finance/expenses/${editing}` : `/api/finance/coops/${coopId}/expenses`, {
        method: editing ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          date: form.date, amountCents, category: form.category, vendor: form.vendor, description: form.description,
          listingId: form.listingId || null, planetTag: form.planetTag || null,
          planetQty: form.planetQty === "" ? null : Number(form.planetQty), planetUnit: form.planetUnit, receiptUrl: form.receiptUrl || null,
        }),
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

  async function importCard() {
    setBusy(true);
    setImportMsg(null);
    try {
      const res = await fetch(`/api/finance/coops/${coopId}/import/stripe`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ since: period.from }) });
      const data = await res.json().catch(() => null);
      if (!res.ok) return setImportMsg({ ok: false, text: data?.error || "Import failed" });
      setImportMsg({ ok: true, text: `Found ${data.found} card transaction${data.found === 1 ? "" : "s"} since ${period.from}: ${data.added} new, ${data.skipped} already imported.` });
      await load();
      onChange();
    } catch {
      setImportMsg({ ok: false, text: "Import failed" });
    } finally {
      setBusy(false);
    }
  }

  function edit(e: Expense) {
    setEditing(e.id);
    setForm({
      date: e.date.slice(0, 10), amount: (e.amountCents / 100).toFixed(2), category: e.category, vendor: e.vendor ?? "", description: e.description ?? "",
      listingId: e.listingId ?? "", planetTag: e.planetTag ?? "", planetQty: e.planetQty?.toString() ?? "", planetUnit: e.planetUnit ?? "", receiptUrl: e.receiptUrl ?? "",
    });
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  async function remove(e: Expense) {
    if (!window.confirm(`Delete this ${dollars(e.amountCents)} expense (${e.vendor || e.category})?`)) return;
    const res = await fetch(`/api/finance/expenses/${e.id}`, { method: "DELETE" });
    if (!res.ok) return setError((await res.json().catch(() => null))?.error || "Could not delete");
    await load();
    onChange();
  }

  const total = expenses.reduce((s, e) => s + e.amountCents, 0);
  const row = { display: "flex", gap: "0.75rem", flexWrap: "wrap" } as const;
  const col = { flex: 1, minWidth: "140px" } as const;

  return (
    <div style={{ display: "grid", gap: "1.5rem" }}>
      {!readOnly && <div className="card">
        <p style={{ fontWeight: 600, marginBottom: "1rem" }}>{editing ? "Edit expense" : "Add an expense"}</p>
        {error && <div className="alert alert--error" style={{ marginBottom: "1rem" }}>{error}</div>}
        <div style={row}>
          <div className="form-group" style={col}><label>Date</label><input type="date" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} /></div>
          <div className="form-group" style={col}><label>Amount (USD)</label><input type="text" inputMode="decimal" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} placeholder="0.00" /></div>
          <div className="form-group" style={col}>
            <label>Category</label>
            <select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>
              {CATEGORIES.map((c) => <option key={c}>{c}</option>)}
            </select>
          </div>
        </div>
        <div style={row}>
          <div className="form-group" style={col}><label>Vendor (optional)</label><input type="text" value={form.vendor} onChange={(e) => setForm({ ...form, vendor: e.target.value })} /></div>
          <div className="form-group" style={col}>
            <label>For which listing? (optional)</label>
            <select value={form.listingId} onChange={(e) => setForm({ ...form, listingId: e.target.value })}>
              <option value="">General, not one product</option>
              {listings.map((l) => <option key={l.id} value={l.id}>{l.title}</option>)}
            </select>
          </div>
        </div>
        <div className="form-group"><label>What was it? (optional)</label><input type="text" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></div>
        <div style={row}>
          <div className="form-group" style={col}>
            <label>Planet tag (optional)</label>
            <select value={form.planetTag} onChange={(e) => setForm({ ...form, planetTag: e.target.value })}>
              {TAGS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
          </div>
          <div className="form-group" style={{ ...col, flex: "0 0 120px", minWidth: "100px" }}><label>Amount measured</label><input type="text" inputMode="decimal" value={form.planetQty} onChange={(e) => setForm({ ...form, planetQty: e.target.value.replace(/[^\d.]/g, "") })} placeholder="e.g. 12" /></div>
          <div className="form-group" style={{ ...col, flex: "0 0 140px", minWidth: "100px" }}><label>Measured in</label><input type="text" value={form.planetUnit} onChange={(e) => setForm({ ...form, planetUnit: e.target.value })} placeholder="lb, miles, items" /></div>
        </div>
        <div className="form-group">
          <label>Receipt photo (optional)</label>
          <div style={{ display: "flex", gap: "0.75rem", alignItems: "center", flexWrap: "wrap" }}>
            {form.receiptUrl && <a href={form.receiptUrl} target="_blank" rel="noreferrer">View receipt</a>}
            <label className="btn btn--ghost btn--sm" style={{ cursor: "pointer", margin: 0 }}>
              {form.receiptUrl ? "Replace" : "+ Add photo"}
              <input type="file" accept="image/jpeg,image/png,image/webp,image/gif" disabled={busy} style={{ display: "none" }}
                onChange={(e) => { const f = e.target.files?.[0]; if (f) uploadReceipt(f); e.target.value = ""; }} />
            </label>
            {form.receiptUrl && <button className="btn btn--ghost btn--sm" onClick={() => setForm({ ...form, receiptUrl: "" })}>Remove</button>}
          </div>
        </div>
        <div style={{ display: "flex", gap: "0.5rem" }}>
          <button className="btn btn--primary" disabled={busy} onClick={save}>{busy ? "Saving…" : editing ? "Save changes" : "Add expense"}</button>
          {editing && <button className="btn btn--ghost" onClick={() => { setEditing(null); setForm(blank()); setError(""); }}>Cancel</button>}
        </div>
      </div>}

      <div className="card">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "0.75rem", flexWrap: "wrap", marginBottom: "1rem" }}>
          <p style={{ fontWeight: 600, margin: 0 }}>Expenses in this period ({dollars(total)})</p>
          {isOwner && !readOnly && <button className="btn btn--secondary btn--sm" disabled={busy} onClick={importCard}>Import Stripe card purchases</button>}
        </div>
        {importMsg && <div className={`alert ${importMsg.ok ? "alert--info" : "alert--error"}`} style={{ marginBottom: "1rem" }}>{importMsg.text}</div>}
        {!readOnly && expenses.some((e) => e.category === "Needs category") && <div className="alert alert--info" style={{ marginBottom: "1rem" }}>{expenses.filter((e) => e.category === "Needs category").length} imported purchase(s) need a category. Click Edit to set one, link a listing, add a receipt or a Planet tag.</div>}
        {expenses.length === 0 ? <p style={{ color: "var(--color-text-muted)" }}>Nothing recorded for these dates.</p> : (
          <div style={{ overflowX: "auto" }}>
            <table className="ll-table" style={{ fontVariantNumeric: "tabular-nums" }}>
              <thead><tr><th>Date</th><th>Amount</th><th>Category</th><th>Vendor / what</th><th>Listing</th><th>Planet</th>{!readOnly && <th>Receipt</th>}{!readOnly && <th></th>}</tr></thead>
              <tbody>
                {expenses.map((e) => (
                  <tr key={e.id}>
                    <td>{e.date.slice(0, 10)}</td>
                    <td style={{ fontWeight: 700 }}>{dollars(e.amountCents)}</td>
                    <td>{e.category === "Needs category" ? <span className="badge badge--gold">Needs category</span> : e.category}</td>
                    <td>{[e.vendor, e.description].filter(Boolean).join(" — ") || "—"}{e.source !== "MANUAL" && <> <span className="badge badge--muted">{e.source.toLowerCase()}</span></>}</td>
                    <td>{e.listing?.title ?? "—"}</td>
                    <td>{TAGS.find(([v]) => v === e.planetTag)?.[1] ?? ""}{e.planetQty != null && ` · ${e.planetQty} ${e.planetUnit}`}</td>
                    {!readOnly && <td>{e.receiptUrl ? <a href={e.receiptUrl} target="_blank" rel="noreferrer">View</a> : "—"}</td>}
                    {!readOnly && <td style={{ whiteSpace: "nowrap" }}>
                      {(isOwner || e.source === "MANUAL") && <button className="btn btn--ghost btn--sm" onClick={() => edit(e)}>Edit</button>}
                      <button className="btn btn--ghost btn--sm" onClick={() => remove(e)}>Delete</button>
                    </td>}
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
