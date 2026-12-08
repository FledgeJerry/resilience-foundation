import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { requireCoopMember } from "@/lib/coopAuth";

type Params = { params: Promise<{ coopId: string }> };

// The internal revenue-split ledger for a co-op's sales — bookkeeping, not real payouts.
export async function GET(req: Request, { params }: Params) {
  try {
    const session = await auth();
    if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const { coopId } = await params;
    const membership = await requireCoopMember(session.user.id, coopId);
    if (!membership) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

    const { searchParams } = new URL(req.url);
    const unpaidOnly = searchParams.get("unpaidOnly") === "true";

    const allocations = await prisma.orderSplitAllocation.findMany({
      where: {
        order: { coopId },
        ...(unpaidOnly ? { paidOut: false } : {}),
      },
      include: {
        order: { select: { id: true, buyerName: true, channel: true, createdAt: true, listing: { select: { title: true } } } },
        payee: { select: { name: true, holderUser: { select: { name: true, email: true } } } },
      },
      orderBy: { createdAt: "desc" },
    });

    return NextResponse.json(allocations);
  } catch (err) {
    console.error("GET /api/marketplace/coops/[coopId]/allocations error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
