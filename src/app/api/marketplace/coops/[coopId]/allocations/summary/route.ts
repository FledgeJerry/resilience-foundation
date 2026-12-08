import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { requireCoopMember } from "@/lib/coopAuth";
import { summarizeByPayee } from "@/lib/allocationSummary";

type Params = { params: Promise<{ coopId: string }> };

export async function GET(_req: Request, { params }: Params) {
  try {
    const session = await auth();
    if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const { coopId } = await params;
    const membership = await requireCoopMember(session.user.id, coopId);
    if (!membership) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

    const allocations = await prisma.orderSplitAllocation.findMany({
      where: { order: { coopId, status: { notIn: ["REFUNDED", "CANCELLED"] } } },
      select: { label: true, amountCents: true, paidOut: true, isWorker: true, payee: { select: { id: true, name: true } } },
      orderBy: { createdAt: "asc" },
    });

    return NextResponse.json(summarizeByPayee(allocations));
  } catch (err) {
    console.error("GET /api/marketplace/coops/[coopId]/allocations/summary error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
