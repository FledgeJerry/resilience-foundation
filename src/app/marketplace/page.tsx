"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import CartLink from "@/components/CartLink";

type Listing = {
  id: string; title: string; slug: string; priceCents: number; images: string[]; type: string; inventory: number | null;
  coop: { id: string; name: string; slug: string; logoUrl: string | null };
};

function dollars(cents: number) {
  return `$${(cents / 100).toFixed(2)}`;
}

export default function MarketplacePage() {
  const [listings, setListings] = useState<Listing[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch("/api/public/marketplace/listings").then((r) => r.json()).then((d) => { setListings(d); setLoading(false); });
  }, []);

  return (
    <div>
      <CartLink />
      <span className="eyebrow">Co-op Marketplace</span>
      <h1 style={{ marginBottom: "0.75rem" }}>Shop from worker-owned co-ops.</h1>
      <p style={{ color: "var(--color-text-secondary)", maxWidth: "640px", marginBottom: "1.5rem" }}>
        Every purchase goes directly to the co-op that made it — merchandise, services, and more, straight from the people who build it, all in one place.
      </p>
      <Link href="/marketplace/co-ops" className="btn btn--secondary" style={{ marginBottom: "2rem", display: "inline-block" }}>
        Browse by co-op →
      </Link>

      {loading && <p style={{ color: "var(--color-text-muted)" }}>Loading…</p>}
      {!loading && listings.length === 0 && <p style={{ color: "var(--color-text-muted)" }}>Nothing for sale right now — check back soon.</p>}

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(220px, 1fr))", gap: "1.25rem" }}>
        {listings.map((listing) => (
          <Link key={listing.id} href={`/marketplace/${listing.coop.slug}/${listing.slug}`} className="card" style={{ display: "block", textDecoration: "none" }}>
            {listing.images[0] ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={listing.images[0]} alt={listing.title} style={{ width: "100%", aspectRatio: "1", objectFit: "cover", borderRadius: "6px", marginBottom: "0.75rem" }} />
            ) : (
              <div style={{ width: "100%", aspectRatio: "1", borderRadius: "6px", background: "var(--color-surface-raised)", marginBottom: "0.75rem" }} />
            )}
            <p style={{ fontWeight: 600, margin: "0 0 0.3rem", color: "var(--color-limestone)" }}>{listing.title}</p>
            <p style={{ fontSize: "0.9rem", color: "var(--color-dome-gold)", margin: "0 0 0.4rem" }}>{dollars(listing.priceCents)}</p>
            <div style={{ display: "flex", alignItems: "center", gap: "0.4rem" }}>
              {listing.coop.logoUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={listing.coop.logoUrl} alt={listing.coop.name} style={{ width: "18px", height: "18px", borderRadius: "4px", objectFit: "cover" }} />
              ) : null}
              <p style={{ fontSize: "0.75rem", color: "var(--color-text-muted)", margin: 0 }}>{listing.coop.name}</p>
            </div>
            {listing.inventory === 0 && <span className="badge badge--muted" style={{ marginTop: "0.4rem", display: "inline-block" }}>Sold out</span>}
          </Link>
        ))}
      </div>
    </div>
  );
}
