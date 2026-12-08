"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import CartLink from "@/components/CartLink";
import { addToCart } from "@/lib/cart";
import { MAX_LINE_QTY, MAX_NOTE_CHARS, SHIPPING_CENTS } from "@/lib/cartLimits";

type Listing = { id: string; title: string; slug: string; description: string | null; priceCents: number; images: string[]; type: string; inventory: number | null };
type CoopStorefront = { id: string; name: string; slug: string; tagline: string | null; logoUrl: string | null; listings: Listing[] };

function dollars(cents: number) {
  return `$${(cents / 100).toFixed(2)}`;
}

export default function ListingDetailPage() {
  const { coopSlug, listingSlug } = useParams<{ coopSlug: string; listingSlug: string }>();
  const [coop, setCoop] = useState<CoopStorefront | null>(null);
  const [loading, setLoading] = useState(true);
  const [quantity, setQuantity] = useState(1);
  const [note, setNote] = useState("");
  const [added, setAdded] = useState(false);
  const [error, setError] = useState("");
  const [activeImage, setActiveImage] = useState(0);

  useEffect(() => {
    fetch(`/api/public/marketplace/coops/${coopSlug}`).then(async (r) => {
      if (r.ok) setCoop(await r.json());
      setLoading(false);
    });
  }, [coopSlug]);

  const listing = coop?.listings.find((l) => l.slug === listingSlug) ?? null;
  const soldOut = listing?.inventory === 0;

  function handleAdd() {
    if (!coop || !listing) return;
    setError("");
    if (!addToCart(coop.slug, { listingId: listing.id, quantity, note })) {
      return setError("Your cart is full — check out first");
    }
    setAdded(true);
    setNote("");
    setQuantity(1);
  }

  if (loading) return <p style={{ color: "var(--color-text-muted)" }}>Loading…</p>;
  if (!coop || !listing) {
    return (
      <div>
        <p>This item couldn&apos;t be found.</p>
        <Link href="/marketplace" className="btn btn--secondary" style={{ marginTop: "1rem" }}>Back to marketplace</Link>
      </div>
    );
  }

  return (
    <div>
      <CartLink />
      <Link href={`/marketplace/${coop.slug}`} style={{ fontSize: "0.8rem", color: "var(--color-text-muted)", display: "inline-block", marginBottom: "1.5rem" }}>
        ← Back to {coop.name}
      </Link>

      <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) minmax(0, 1fr)", gap: "2.5rem", alignItems: "flex-start" }}>
        <div>
          {listing.images.length > 0 ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={listing.images[activeImage]} alt={listing.title} style={{ width: "100%", aspectRatio: "1", objectFit: "cover", borderRadius: "10px" }} />
          ) : (
            <div style={{ width: "100%", aspectRatio: "1", borderRadius: "10px", background: "var(--color-surface-raised)" }} />
          )}
          {listing.images.length > 1 && (
            <div style={{ display: "flex", gap: "0.5rem", marginTop: "0.75rem" }}>
              {listing.images.map((src, i) => (
                // eslint-disable-next-line @next/next/no-img-element
                <img key={src} src={src} alt="" onClick={() => setActiveImage(i)}
                  style={{ width: "56px", height: "56px", objectFit: "cover", borderRadius: "6px", cursor: "pointer", border: i === activeImage ? "2px solid var(--color-dome-gold)" : "1px solid var(--color-border)" }} />
              ))}
            </div>
          )}
        </div>

        <div>
          <span className="eyebrow">{coop.name}</span>
          <h1 style={{ marginBottom: "0.5rem" }}>{listing.title}</h1>
          <p style={{ fontSize: "1.4rem", color: "var(--color-dome-gold)", fontWeight: 700, marginBottom: "1.25rem" }}>{dollars(listing.priceCents)}</p>
          {listing.type === "PHYSICAL" && (
            <p style={{ fontSize: "0.85rem", color: "var(--color-text-muted)", marginBottom: "1.25rem" }}>
              Shipping is {dollars(SHIPPING_CENTS)} per order, or pick up locally for free.
            </p>
          )}
          {listing.description && <p style={{ color: "var(--color-text-secondary)", lineHeight: 1.7, marginBottom: "1.5rem" }}>{listing.description}</p>}

          {soldOut ? (
            <span className="badge badge--muted">Sold out</span>
          ) : (
            <>
              {error && <div className="alert alert--error" style={{ marginBottom: "1rem" }}>{error}</div>}
              <div style={{ display: "flex", gap: "0.75rem", alignItems: "center", marginBottom: "1.25rem" }}>
                <label style={{ margin: 0 }}>Qty</label>
                <input type="number" min={1} max={Math.min(listing.inventory ?? MAX_LINE_QTY, MAX_LINE_QTY)} value={quantity}
                  onChange={(e) => setQuantity(Math.max(1, Math.min(MAX_LINE_QTY, Number(e.target.value))))}
                  style={{ width: "80px" }} />
              </div>
              <div className="form-group">
                <label>Size or special instructions</label>
                <textarea value={note} maxLength={MAX_NOTE_CHARS} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Large, black" />
              </div>
              <button className="btn btn--primary btn--lg" onClick={handleAdd}>Add to cart</button>
              {added && (
                <p style={{ marginTop: "1rem" }}>
                  Added ✓ <Link href="/marketplace/cart">View cart and check out →</Link>
                </p>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
