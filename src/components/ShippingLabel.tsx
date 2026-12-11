"use client";

import { useState } from "react";

export type LabelFields = {
  shipCarrier: string | null; shipService: string | null; trackingNumber: string | null; trackingUrl: string | null;
  labelUrl: string | null; labelCostCents: number | null; trackingEmailedAt: string | null;
};
type Rate = { id: string; service: string; cents: number; days: number | null };

const dollars = (cents: number) => `$${(cents / 100).toFixed(2)}`;

// Shipping label controls for one online order: price it, buy it, print it.
export default function ShippingLabel({ orderId, label, onChange }: { orderId: string; label: LabelFields; onChange: () => void }) {
  const [quote, setQuote] = useState<{ shipmentId: string; weightOz: number; test: boolean; rates: Rate[] } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function post(url: string, body?: object) {
    const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
    const data = await res.json().catch(() => null);
    if (!res.ok) throw new Error(data?.error || `Something went wrong (${res.status})`);
    return data;
  }

  async function getRates() {
    setBusy(true);
    setError("");
    try {
      setQuote(await post(`/api/marketplace/orders/${orderId}/rates`));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not get rates");
    } finally {
      setBusy(false);
    }
  }

  async function buy(rate: Rate) {
    if (!quote) return;
    if (!quote.test && !window.confirm(`Buy this ${rate.service} label for ${dollars(rate.cents)}? Real postage is charged to your EasyPost account.`)) return;
    setBusy(true);
    setError("");
    try {
      await post(`/api/marketplace/orders/${orderId}/label`, { shipmentId: quote.shipmentId, rateId: rate.id });
      setQuote(null);
      onChange();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not buy the label");
    } finally {
      setBusy(false);
    }
  }

  if (label.trackingNumber) {
    return (
      <div style={{ fontSize: "0.8rem", marginTop: "0.4rem" }}>
        {label.shipCarrier} {label.shipService}{label.labelCostCents != null && ` · ${dollars(label.labelCostCents)}`}
        <br />
        {label.labelUrl && <a href={label.labelUrl} target="_blank" rel="noreferrer">Print label (PDF)</a>}
        {label.trackingUrl && <> · <a href={label.trackingUrl} target="_blank" rel="noreferrer">Track</a></>}
        <br /><span style={{ color: "var(--color-text-muted)" }}>{label.trackingNumber}{label.trackingEmailedAt ? " · buyer emailed" : ""}</span>
      </div>
    );
  }

  return (
    <div style={{ marginTop: "0.4rem" }}>
      {error && <div className="alert alert--error" style={{ marginBottom: "0.4rem", fontSize: "0.8rem" }}>{error}</div>}
      {quote ? (
        <div style={{ fontSize: "0.8rem" }}>
          {quote.test && <div className="badge badge--gold" style={{ marginBottom: "0.3rem" }}>Test mode: fake labels</div>}
          <div style={{ color: "var(--color-text-muted)", marginBottom: "0.3rem" }}>{quote.weightOz} oz package</div>
          {quote.rates.map((r) => (
            <div key={r.id} style={{ marginBottom: "0.3rem" }}>
              <button className="btn btn--secondary btn--sm" disabled={busy} onClick={() => buy(r)}>Buy {dollars(r.cents)}</button>{" "}
              {r.service}{r.days != null && ` · ${r.days} day${r.days === 1 ? "" : "s"}`}
            </div>
          ))}
          <button className="btn btn--ghost btn--sm" disabled={busy} onClick={() => setQuote(null)}>Cancel</button>
        </div>
      ) : (
        <button className="btn btn--ghost btn--sm" disabled={busy} style={{ whiteSpace: "nowrap" }} onClick={getRates}>{busy ? "Checking…" : "Shipping label"}</button>
      )}
    </div>
  );
}
