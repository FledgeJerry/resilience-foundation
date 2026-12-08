import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { requireCoopOwner } from "@/lib/coopAuth";

type Params = { params: Promise<{ id: string }> };

// Permanently removes an order; its split allocations cascade with it. This is
// bookkeeping only — it never refunds a card payment.
export async function DELETE(_req: Request, { params }: Params) {
  try {
    const session = await auth();
    if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const { id } = await params;
    const order = await prisma.order.findUnique({ where: { id }, include: { listing: true } });
    if (!order) return NextResponse.json({ error: "Not found" }, { status: 404 });

    const owner = await requireCoopOwner(session.user.id, order.coopId);
    if (!owner) return NextResponse.json({ error: "Only the co-op owner can delete orders" }, { status: 403 });

    await prisma.$transaction(async (tx) => {
      await tx.order.delete({ where: { id } });

      if (order.listing.inventory != null) {
        await tx.listing.update({ where: { id: order.listingId }, data: { inventory: { increment: order.quantity } } });
      }

      // A cart checkout records its shipping and card fee on one line. If that
      // line is the one deleted, move them to another line of the same checkout.
      if (order.stripeSessionId && (order.shippingCents || order.applicationFeeCents)) {
        const next = await tx.order.findFirst({
          where: { stripeSessionId: order.stripeSessionId },
          orderBy: { lineIndex: "asc" },
        });
        if (next) {
          await tx.order.update({
            where: { id: next.id },
            data: {
              shippingCents: { increment: order.shippingCents },
              applicationFeeCents: { increment: order.applicationFeeCents },
            },
          });
        }
      }
    });

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("DELETE /api/marketplace/orders/[id] error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
