"use client";

import { use, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import FinancesPanel from "@/components/finance/FinancesPanel";

type Entry = { id: string; name: string; isMember: boolean };

// One co-op's books. Read-only here; members edit from Marketplace > Manage > Finances.
export default function CoopFinancesPage({ params }: { params: Promise<{ coopId: string }> }) {
  const { coopId } = use(params);
  const { status } = useSession();
  const router = useRouter();
  const [coop, setCoop] = useState<Entry | null | undefined>(undefined);

  useEffect(() => {
    if (status === "unauthenticated") { router.push("/login"); return; }
    if (status !== "authenticated") return;
    fetch("/api/finance/coops").then(async (r) => {
      const list: Entry[] = r.ok ? await r.json() : [];
      setCoop(list.find((c) => c.id === coopId) ?? null);
    });
  }, [status, router, coopId]);

  if (coop === undefined) return <p style={{ color: "var(--color-text-muted)" }}>Loading…</p>;
  if (coop === null) return <p>Co-op not found. <Link href="/finances">See all co-ops</Link></p>;

  return (
    <div>
      <Link href="/finances" style={{ fontSize: "0.85rem" }}>← All co-ops</Link>
      <h1 style={{ margin: "0.5rem 0" }}>{coop.name}</h1>
      <div className="alert alert--info" style={{ marginBottom: "1.5rem" }}>
        Read-only view of the books. <Link href={`/handbook?viewCoop=${coop.id}`}>Read their workbook (handbook)</Link>.
        {coop.isMember && <> You&apos;re a member: <Link href={`/marketplace/manage?coopId=${coop.id}&tab=finances`}>edit in Manage</Link>.</>}
      </div>
      <FinancesPanel coopId={coop.id} isOwner={false} readOnly listings={[]} />
    </div>
  );
}
