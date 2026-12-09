import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { requireCoopMember } from "@/lib/coopAuth";

type Params = { params: Promise<{ id: string }> };

export async function PATCH(req: Request, { params }: Params) {
  try {
    const session = await auth();
    if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const { id } = await params;
    const allocation = await prisma.orderSplitAllocation.findUnique({
      where: { id },
      include: { order: { select: { coopId: true } } },
    });
    if (!allocation) return NextResponse.json({ error: "Not found" }, { status: 404 });

    const membership = await requireCoopMember(session.user.id, allocation.order.coopId);
    if (!membership) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

    const { paidOut } = await req.json();
    if (allocation.stripeTransferId) {
      return NextResponse.json({ error: `Paid through Stripe (${allocation.stripeTransferId}); it can't be changed here` }, { status: 400 });
    }
    if (paidOut && allocation.isWorker && !allocation.payeeId) {
      return NextResponse.json({ error: "Name the worker in the Orders tab before marking this paid" }, { status: 400 });
    }
    const updated = await prisma.orderSplitAllocation.update({
      where: { id },
      data: { paidOut: !!paidOut, paidOutAt: paidOut ? new Date() : null },
    });

    return NextResponse.json(updated);
  } catch (err) {
    console.error("PATCH /api/marketplace/allocations/[id] error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
