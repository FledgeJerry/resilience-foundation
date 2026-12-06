"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";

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
  const [buying, setBuying] = useState(false);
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

  async function handleBuy() {
    if (!listing) return;
    setBuying(true);
    setError("");
    const res = await fetch("/api/marketplace/checkout", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ listingId: listing.id, quantity }),
    });
    const data = await res.json();
    setBuying(false);
    if (!res.ok) return setError(data.error || "Something went wrong");
    window.location.href = data.url;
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
          {listing.description && <p style={{ color: "var(--color-text-secondary)", lineHeight: 1.7, marginBottom: "1.5rem" }}>{listing.description}</p>}

          {soldOut ? (
            <span className="badge badge--muted">Sold out</span>
          ) : (
            <>
              {error && <div className="alert alert--error" style={{ marginBottom: "1rem" }}>{error}</div>}
              <div style={{ display: "flex", gap: "0.75rem", alignItems: "center", marginBottom: "1.25rem" }}>
                <label style={{ margin: 0 }}>Qty</label>
                <input type="number" min={1} max={listing.inventory ?? 20} value={quantity}
                  onChange={(e) => setQuantity(Math.max(1, Number(e.target.value)))}
                  style={{ width: "80px" }} />
              </div>
              <button className="btn btn--primary btn--lg" disabled={buying} onClick={handleBuy}>
                {buying ? "Redirecting…" : "Buy now"}
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
