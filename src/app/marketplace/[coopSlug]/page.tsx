"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import CartLink from "@/components/CartLink";

type Listing = { id: string; title: string; slug: string; description: string | null; priceCents: number; images: string[]; type: string; inventory: number | null };
type CoopStorefront = { id: string; name: string; slug: string; tagline: string | null; logoUrl: string | null; listings: Listing[] };

function dollars(cents: number) {
  return `$${(cents / 100).toFixed(2)}`;
}

export default function CoopStorefrontPage() {
  const { coopSlug } = useParams<{ coopSlug: string }>();
  const [coop, setCoop] = useState<CoopStorefront | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);

  useEffect(() => {
    fetch(`/api/public/marketplace/coops/${coopSlug}`).then(async (r) => {
      if (!r.ok) { setNotFound(true); setLoading(false); return; }
      setCoop(await r.json());
      setLoading(false);
    });
  }, [coopSlug]);

  if (loading) return <p style={{ color: "var(--color-text-muted)" }}>Loading…</p>;
  if (notFound || !coop) {
    return (
      <div>
        <p>This shop doesn&apos;t exist (yet).</p>
        <Link href="/marketplace" className="btn btn--secondary" style={{ marginTop: "1rem" }}>Back to marketplace</Link>
      </div>
    );
  }

  return (
    <div>
      <CartLink />
      <div style={{ display: "flex", alignItems: "center", gap: "1rem", marginBottom: "0.5rem" }}>
        {coop.logoUrl && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={coop.logoUrl} alt={coop.name} style={{ width: "56px", height: "56px", borderRadius: "10px", objectFit: "cover" }} />
        )}
        <div>
          <span className="eyebrow">Co-op Marketplace</span>
          <h1 style={{ margin: 0 }}>{coop.name}</h1>
        </div>
      </div>
      {coop.tagline && <p style={{ color: "var(--color-text-secondary)", marginBottom: "2.5rem" }}>{coop.tagline}</p>}

      {coop.listings.length === 0 && <p style={{ color: "var(--color-text-muted)" }}>Nothing for sale right now — check back soon.</p>}

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(220px, 1fr))", gap: "1.25rem" }}>
        {coop.listings.map((listing) => (
          <Link key={listing.id} href={`/marketplace/${coop.slug}/${listing.slug}`} className="card" style={{ display: "block", textDecoration: "none" }}>
            {listing.images[0] ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={listing.images[0]} alt={listing.title} style={{ width: "100%", aspectRatio: "1", objectFit: "cover", borderRadius: "6px", marginBottom: "0.75rem" }} />
            ) : (
              <div style={{ width: "100%", aspectRatio: "1", borderRadius: "6px", background: "var(--color-surface-raised)", marginBottom: "0.75rem" }} />
            )}
            <p style={{ fontWeight: 600, margin: "0 0 0.3rem", color: "var(--color-limestone)" }}>{listing.title}</p>
            <p style={{ fontSize: "0.9rem", color: "var(--color-dome-gold)", margin: 0 }}>{dollars(listing.priceCents)}</p>
            {listing.inventory === 0 && <span className="badge badge--muted" style={{ marginTop: "0.4rem", display: "inline-block" }}>Sold out</span>}
          </Link>
        ))}
      </div>
    </div>
  );
}
