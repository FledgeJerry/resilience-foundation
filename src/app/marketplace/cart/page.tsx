"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useCarts, setCart, type CartLine } from "@/lib/cart";
import { MAX_LINE_QTY, MAX_NOTE_CHARS, SHIPPING_CENTS } from "@/lib/cartLimits";

type Listing = { id: string; title: string; slug: string; priceCents: number; images: string[]; type: string };
type CoopStorefront = { name: string; slug: string; listings: Listing[] };

function dollars(cents: number) {
  return `$${(cents / 100).toFixed(2)}`;
}

function CoopCart({ coopSlug, lines }: { coopSlug: string; lines: CartLine[] }) {
  const [coop, setCoop] = useState<CoopStorefront | null>(null);
  const [loading, setLoading] = useState(true);
  const [buying, setBuying] = useState(false);
  const [error, setError] = useState("");
  const [pickup, setPickup] = useState(false);

  useEffect(() => {
    fetch(`/api/public/marketplace/coops/${coopSlug}`)
      .then(async (r) => { if (r.ok) setCoop(await r.json()); })
      .finally(() => setLoading(false));
  }, [coopSlug]);

  if (loading) return <p style={{ color: "var(--color-text-muted)" }}>Loading…</p>;

  const rows = lines.map((line, i) => ({ line, i, listing: coop?.listings.find((l) => l.id === line.listingId) }));
  const subtotal = rows.reduce((sum, r) => sum + (r.listing ? r.listing.priceCents * r.line.quantity : 0), 0);
  const hasPhysical = rows.some((r) => r.listing?.type === "PHYSICAL");
  const total = subtotal + (hasPhysical && !pickup ? SHIPPING_CENTS : 0);
  const hasUnavailable = rows.some((r) => !r.listing);

  function update(i: number, change: Partial<CartLine>) {
    setError("");
    setCart(coopSlug, lines.map((l, j) => (j === i ? { ...l, ...change } : l)));
  }

  async function checkout() {
    setBuying(true);
    setError("");
    try {
      const res = await fetch("/api/marketplace/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ items: lines, pickup }),
      });
      const data = await res.json();
      if (res.ok) { window.location.href = data.url; return; }
      setError(data.error || "Something went wrong");
    } catch {
      setError("Something went wrong — please try again");
    }
    setBuying(false);
  }

  return (
    <div className="card" style={{ marginBottom: "1.5rem" }}>
      <p style={{ fontWeight: 600, marginBottom: "1rem" }}>
        {coop ? <Link href={`/marketplace/${coop.slug}`}>{coop.name}</Link> : coopSlug}
      </p>
      {rows.map(({ line, i, listing }) => (
        <div key={i} style={{ borderTop: "1px solid var(--color-border)", padding: "1rem 0" }}>
          <div style={{ display: "flex", gap: "0.75rem", alignItems: "center", flexWrap: "wrap", marginBottom: "0.5rem" }}>
            <p style={{ flex: 1, minWidth: "160px", margin: 0 }}>
              {listing ? `${listing.title} — ${dollars(listing.priceCents)}` : "This item is no longer available"}
            </p>
            {listing && (
              <input type="number" min={1} max={MAX_LINE_QTY} value={line.quantity} aria-label="Quantity" style={{ width: "80px" }}
                onChange={(e) => update(i, { quantity: Math.max(1, Math.min(MAX_LINE_QTY, Math.round(Number(e.target.value)) || 1)) })} />
            )}
            <button className="btn btn--ghost btn--sm" onClick={() => setCart(coopSlug, lines.filter((_, j) => j !== i))}>Remove</button>
          </div>
          {listing && (
            <input type="text" value={line.note} maxLength={MAX_NOTE_CHARS} aria-label="Size or special instructions"
              placeholder="Size or special instructions" onChange={(e) => update(i, { note: e.target.value })} />
          )}
        </div>
      ))}
      {hasPhysical && (
        <div style={{ borderTop: "1px solid var(--color-border)", padding: "1rem 0" }}>
          {[
            { value: false, label: `Ship to me — ${dollars(SHIPPING_CENTS)} per order` },
            { value: true, label: "Local pickup — free (the co-op will contact you)" },
          ].map((option) => (
            <label key={String(option.value)} style={{ display: "flex", alignItems: "center", gap: "0.5rem", margin: "0 0 0.5rem" }}>
              <input type="radio" name={`delivery-${coopSlug}`} checked={pickup === option.value}
                onChange={() => setPickup(option.value)} style={{ width: "auto" }} />
              {option.label}
            </label>
          ))}
        </div>
      )}
      {error && <div className="alert alert--error" style={{ marginBottom: "1rem" }}>{error}</div>}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "1rem" }}>
        <p style={{ fontWeight: 700, margin: 0 }}>Total {dollars(total)}</p>
        <button className="btn btn--primary" disabled={buying || hasUnavailable} onClick={checkout}>
          {buying ? "Redirecting…" : "Check out"}
        </button>
      </div>
    </div>
  );
}

export default function CartPage() {
  const carts = useCarts();
  const entries = Object.entries(carts);

  return (
    <div style={{ maxWidth: "640px" }}>
      <span className="eyebrow">Co-op Marketplace</span>
      <h1 style={{ marginBottom: "1rem" }}>Your cart</h1>
      {entries.length > 1 && (
        <p style={{ color: "var(--color-text-secondary)", marginBottom: "1.5rem" }}>
          Each co-op is paid directly, so you check out with each one separately.
        </p>
      )}
      {entries.length === 0 && <p style={{ color: "var(--color-text-muted)" }}>Your cart is empty.</p>}
      {entries.map(([slug, lines]) => <CoopCart key={slug} coopSlug={slug} lines={lines} />)}
      <Link href="/marketplace" className="btn btn--secondary">Keep shopping</Link>
    </div>
  );
}
