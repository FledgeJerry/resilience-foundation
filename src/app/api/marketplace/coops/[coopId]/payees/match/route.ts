import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { requireCoopOwner } from "@/lib/coopAuth";
import { labelKey } from "@/lib/labelKey";

type Params = { params: Promise<{ coopId: string }> };

// Moves every split rule and ledger entry carrying a label from one payee to
// another. From none = matching an old label; to none = undoing that. A label
// can instead be marked as the worker share (toWorker), or unmarked
// (fromWorker). The label text itself is never changed, so any of it can be undone.
export async function POST(req: Request, { params }: Params) {
  try {
    const session = await auth();
    if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const { coopId } = await params;
    if (!(await requireCoopOwner(session.user.id, coopId))) {
      return NextResponse.json({ error: "Only the co-op owner can match labels" }, { status: 403 });
    }

    const body = await req.json();
    if (typeof body.label !== "string") return NextResponse.json({ error: "label required" }, { status: 400 });
    const from: string | null = body.fromPayeeId ? String(body.fromPayeeId) : null;
    const to: string | null = body.toPayeeId ? String(body.toPayeeId) : null;
    if (to && !(await prisma.payee.findFirst({ where: { id: to, coopId } }))) {
      return NextResponse.json({ error: "Payee not found" }, { status: 404 });
    }

    const toWorker = body.toWorker === true;
    const fromWorker = body.fromWorker === true;
    const key = labelKey(body.label);
    const select = { id: true, label: true } as const;
    const source = fromWorker ? { isWorker: true } : { isWorker: false, payeeId: from };
    const [rules, allocations] = await Promise.all([
      prisma.splitRule.findMany({ where: { listing: { coopId }, ...source }, select }),
      prisma.orderSplitAllocation.findMany({ where: { order: { coopId }, ...source }, select: { ...select, order: { select: { quantity: true } } } }),
    ]);
    const ids = (rows: { id: string; label: string }[]) => rows.filter((r) => labelKey(r.label) === key).map((r) => r.id);

    const data = toWorker ? { payeeId: null, isWorker: true } : { payeeId: to, isWorker: false };
    const matching = allocations.filter((a) => labelKey(a.label) === key);

    const [movedRules, movedEntries] = await prisma.$transaction([
      prisma.splitRule.updateMany({ where: { id: { in: ids(rules) } }, data }),
      prisma.orderSplitAllocation.updateMany({ where: { id: { in: ids(allocations) } }, data: { ...data, workerUnits: null } }),
      // A worker share covers all of its order's units.
      ...(toWorker
        ? matching.map((a) => prisma.orderSplitAllocation.update({ where: { id: a.id }, data: { workerUnits: a.order.quantity } }))
        : []),
    ]);
    return NextResponse.json({ rules: movedRules.count, entries: movedEntries.count });
  } catch (err) {
    console.error("POST /api/marketplace/coops/[coopId]/payees/match error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
