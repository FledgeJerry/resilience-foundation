"use client";

import { useState } from "react";

export type ShipFrom = {
  shipFromName?: string | null; shipFromStreet?: string | null; shipFromCity?: string | null;
  shipFromState?: string | null; shipFromZip?: string | null; shipFromPhone?: string | null;
};

// The return address printed on shipping labels. Owners only.
export default function ShipFromCard({ coopId, coopName, value, isOwner, onSaved }: {
  coopId: string; coopName: string; value: ShipFrom; isOwner: boolean; onSaved: (v: ShipFrom) => void;
}) {
  const [f, setF] = useState({
    name: value.shipFromName ?? coopName, street: value.shipFromStreet ?? "", city: value.shipFromCity ?? "",
    state: value.shipFromState ?? "", zip: value.shipFromZip ?? "", phone: value.shipFromPhone ?? "",
  });
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  async function save() {
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch(`/api/coops/${coopId}/ship-from`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(f) });
      const data = await res.json().catch(() => null);
      if (!res.ok) return setMsg({ ok: false, text: data?.error || "Could not save" });
      onSaved(data);
      setMsg({ ok: true, text: "Saved" });
    } catch {
      setMsg({ ok: false, text: "Could not save" });
    } finally {
      setBusy(false);
    }
  }

  const field = (label: string, key: keyof typeof f, width?: string) => (
    <div className="form-group" style={{ flex: width ? `0 0 ${width}` : 1, minWidth: "120px" }}>
      <label>{label}</label>
      <input type="text" disabled={!isOwner} value={f[key]} onChange={(e) => setF({ ...f, [key]: e.target.value })} />
    </div>
  );

  return (
    <div className="card" style={{ maxWidth: "520px", marginTop: "2rem" }}>
      <p style={{ fontWeight: 600, marginBottom: "0.5rem" }}>Ship-from address</p>
      <p style={{ fontSize: "0.85rem", color: "var(--color-text-secondary)", marginBottom: "1rem" }}>
        The return address on shipping labels. {!isOwner && "Only the co-op owner can edit this."}
      </p>
      {field("Name on label", "name")}
      {field("Street", "street")}
      <div style={{ display: "flex", gap: "0.75rem", flexWrap: "wrap" }}>
        {field("City", "city")}
        {field("State", "state", "80px")}
        {field("Zip", "zip", "110px")}
      </div>
      {field("Phone (optional)", "phone")}
      {msg && <div className={`alert ${msg.ok ? "alert--info" : "alert--error"}`} style={{ marginBottom: "0.75rem" }}>{msg.text}</div>}
      {isOwner && <button className="btn btn--primary" disabled={busy} onClick={save}>{busy ? "Saving…" : "Save"}</button>}
    </div>
  );
}
