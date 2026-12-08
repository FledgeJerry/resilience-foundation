import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { requireCoopMember, requireCoopOwner } from "@/lib/coopAuth";
import { checkPayee, payeeInclude } from "@/lib/payees";
import { labelKey } from "@/lib/labelKey";

type Params = { params: Promise<{ coopId: string }> };
type LabelRow = { label: string; payeeId: string | null; isWorker: boolean };

// The co-op's payees, plus every label in its splits and ledger with the payee
// (if any) it has been matched to.
export async function GET(_req: Request, { params }: Params) {
  try {
    const session = await auth();
    if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const { coopId } = await params;
    if (!(await requireCoopMember(session.user.id, coopId))) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

    const select = { label: true, payeeId: true, isWorker: true } as const;
    const [payees, rules, allocations] = await Promise.all([
      prisma.payee.findMany({ where: { coopId }, include: payeeInclude, orderBy: { name: "asc" } }),
      prisma.splitRule.findMany({ where: { listing: { coopId } }, select }),
      prisma.orderSplitAllocation.findMany({ where: { order: { coopId } }, select }),
    ]);

    const labels = new Map<string, { label: string; payeeId: string | null; isWorker: boolean; rules: number; entries: number }>();
    const count = (rows: LabelRow[], field: "rules" | "entries") => {
      for (const row of rows) {
        // Worker shares are grouped by label, whoever has been named on them.
        const payeeId = row.isWorker ? null : row.payeeId;
        const key = `${labelKey(row.label)}|${row.isWorker ? "worker" : payeeId ?? ""}`;
        const found = labels.get(key) ?? { label: row.label.trim(), payeeId, isWorker: row.isWorker, rules: 0, entries: 0 };
        found[field] += 1;
        labels.set(key, found);
      }
    };
    count(rules, "rules");
    count(allocations, "entries");

    return NextResponse.json({ payees, labels: [...labels.values()].sort((a, b) => a.label.localeCompare(b.label)) });
  } catch (err) {
    console.error("GET /api/marketplace/coops/[coopId]/payees error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

export async function POST(req: Request, { params }: Params) {
  try {
    const session = await auth();
    if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const { coopId } = await params;
    if (!(await requireCoopOwner(session.user.id, coopId))) {
      return NextResponse.json({ error: "Only the co-op owner can manage payees" }, { status: 403 });
    }

    const body = await req.json();
    const name = String(body.name ?? "").trim();
    const holderUserId = body.holderUserId ? String(body.holderUserId) : null;
    const problem = await checkPayee(coopId, name, holderUserId);
    if (problem) return NextResponse.json({ error: problem }, { status: 400 });

    const payee = await prisma.payee.create({ data: { coopId, name, holderUserId }, include: payeeInclude });
    return NextResponse.json(payee);
  } catch (err) {
    console.error("POST /api/marketplace/coops/[coopId]/payees error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
