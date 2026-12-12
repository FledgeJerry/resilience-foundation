"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useSession } from "next-auth/react";

type Entry = { id: string; name: string; tagline: string | null; logoUrl: string | null; isMember: boolean };

// Every co-op's books, open to anyone signed in. Read-only unless you belong to the co-op.
export default function FinancesIndexPage() {
  const { status } = useSession();
  const router = useRouter();
  const [coops, setCoops] = useState<Entry[] | null>(null);

  useEffect(() => {
    if (status === "unauthenticated") { router.push("/login"); return; }
    if (status !== "authenticated") return;
    fetch("/api/finance/coops").then(async (r) => setCoops(r.ok ? await r.json() : []));
  }, [status, router]);

  return (
    <div>
      <span className="eyebrow">Open books</span>
      <h1 style={{ marginBottom: "0.75rem" }}>Co-op finances</h1>
      <p style={{ color: "var(--color-text-secondary)", maxWidth: "640px", marginBottom: "2rem" }}>
        Transparency is part of how we work. Anyone signed in can see each co-op&apos;s profit and loss, expenses and hours,
        and how it measures up on people, planet and ownership. Customer details, receipts and email addresses stay private.
      </p>
      {coops === null ? <p style={{ color: "var(--color-text-muted)" }}>Loading…</p> : coops.length === 0 ? <p style={{ color: "var(--color-text-muted)" }}>No co-ops yet.</p> : (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(240px, 1fr))", gap: "1.25rem" }}>
          {coops.map((c) => (
            <Link key={c.id} href={`/finances/${c.id}`} className="card" style={{ display: "block", textDecoration: "none" }}>
              <p style={{ fontWeight: 700, marginBottom: "0.25rem" }}>{c.name}{c.isMember && <> <span className="badge badge--gold">yours</span></>}</p>
              {c.tagline && <p style={{ fontSize: "0.85rem", color: "var(--color-text-secondary)" }}>{c.tagline}</p>}
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
