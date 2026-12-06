"use client";

import { useEffect, useState } from "react";
import Link from "next/link";

type CoopSummary = { id: string; name: string; slug: string; tagline: string | null; logoUrl: string | null; listingCount: number };

export default function MarketplaceCoopsDirectoryPage() {
  const [coops, setCoops] = useState<CoopSummary[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch("/api/public/marketplace/coops").then((r) => r.json()).then((d) => { setCoops(d); setLoading(false); });
  }, []);

  return (
    <div>
      <span className="eyebrow">Co-op Marketplace</span>
      <h1 style={{ marginBottom: "0.75rem" }}>Shop by co-op.</h1>
      <p style={{ color: "var(--color-text-secondary)", maxWidth: "640px", marginBottom: "1.5rem" }}>
        Every purchase goes directly to the co-op that made it — merchandise, services, and more, straight from the people who build it.
      </p>
      <Link href="/marketplace" className="btn btn--secondary" style={{ marginBottom: "2rem", display: "inline-block" }}>
        ← See all items
      </Link>

      {loading && <p style={{ color: "var(--color-text-muted)" }}>Loading…</p>}
      {!loading && coops.length === 0 && <p style={{ color: "var(--color-text-muted)" }}>No shops are open yet — check back soon.</p>}

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(240px, 1fr))", gap: "1.25rem" }}>
        {coops.map((c) => (
          <Link key={c.id} href={`/marketplace/${c.slug}`} className="card" style={{ display: "block", textDecoration: "none" }}>
            {c.logoUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={c.logoUrl} alt={c.name} style={{ width: "48px", height: "48px", borderRadius: "8px", objectFit: "cover", marginBottom: "0.75rem" }} />
            ) : (
              <div style={{ width: "48px", height: "48px", borderRadius: "8px", background: "var(--color-surface-raised)", display: "flex", alignItems: "center", justifyContent: "center", fontWeight: 700, color: "var(--color-dome-gold)", marginBottom: "0.75rem" }}>
                {c.name.charAt(0).toUpperCase()}
              </div>
            )}
            <p style={{ fontWeight: 600, margin: "0 0 0.3rem", color: "var(--color-limestone)" }}>{c.name}</p>
            {c.tagline && <p style={{ fontSize: "0.85rem", color: "var(--color-text-secondary)", margin: "0 0 0.5rem" }}>{c.tagline}</p>}
            <p style={{ fontSize: "0.75rem", color: "var(--color-text-muted)", margin: 0 }}>{c.listingCount} item{c.listingCount !== 1 ? "s" : ""}</p>
          </Link>
        ))}
      </div>
    </div>
  );
}
