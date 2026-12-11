import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { requireCoopMember } from "@/lib/coopAuth";

type Params = { params: Promise<{ coopId: string }> };

export async function GET(_req: Request, { params }: Params) {
  try {
    const session = await auth();
    if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const { coopId } = await params;
    const membership = await requireCoopMember(session.user.id, coopId);
    if (!membership) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

    const orders = await prisma.order.findMany({
      where: { coopId },
      select: {
        id: true, status: true, quantity: true, amountTotalCents: true, channel: true, note: true,
        buyerName: true, buyerEmail: true, shippingAddress: true, shippingCents: true, pickup: true, applicationFeeCents: true, createdAt: true,
        shipCarrier: true, shipService: true, trackingNumber: true, trackingUrl: true, labelUrl: true, labelCostCents: true, trackingEmailedAt: true, listing: { select: { title: true, splitRules: { where: { isWorker: true }, select: { id: true } } } },
        allocations: { select: { paidOut: true, isWorker: true, payeeId: true, workerUnits: true, payee: { select: { name: true } } } },
      },
      orderBy: [{ createdAt: "desc" }, { lineIndex: "asc" }],
      take: 200,
    });

    return NextResponse.json(orders);
  } catch (err) {
    console.error("GET /api/marketplace/coops/[coopId]/orders error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
