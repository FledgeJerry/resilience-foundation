import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { requireCoopMember, requireCoopOwner } from "@/lib/coopAuth";
import { sendTrackingNotification } from "@/lib/email";

type Params = { params: Promise<{ id: string }> };

// Marks an order fulfilled (handed over or shipped), or undoes that. Any co-op
// member can do it, for online and in-person sales alike.
export async function PATCH(req: Request, { params }: Params) {
  try {
    const session = await auth();
    if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const { id } = await params;
    const order = await prisma.order.findUnique({ where: { id } });
    if (!order) return NextResponse.json({ error: "Not found" }, { status: 404 });

    const membership = await requireCoopMember(session.user.id, order.coopId);
    if (!membership) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

    const { fulfilled } = await req.json();
    if (typeof fulfilled !== "boolean") return NextResponse.json({ error: "fulfilled must be true or false" }, { status: 400 });
    if (order.status !== "PAID" && order.status !== "FULFILLED") {
      return NextResponse.json({ error: `A ${order.status.toLowerCase()} order can't be marked fulfilled` }, { status: 400 });
    }

    const updated = await prisma.order.update({ where: { id }, data: { status: fulfilled ? "FULFILLED" : "PAID" } });

    // First time a shipped order is fulfilled, send the buyer their tracking link
    // (once per checkout, however many lines it had).
    let trackingEmailed = false;
    if (fulfilled && order.buyerEmail) {
      const rows = await prisma.order.findMany({
        where: order.stripeSessionId ? { stripeSessionId: order.stripeSessionId, coopId: order.coopId } : { id: order.id },
        include: { listing: { select: { title: true } } },
      });
      const coop = await prisma.coop.findUnique({ where: { id: order.coopId }, select: { name: true } });
      const labeled = rows.find((r) => r.trackingNumber);
      if (labeled?.trackingNumber && !rows.some((r) => r.trackingEmailedAt)) {
        try {
          await sendTrackingNotification(order.buyerEmail, order.buyerName ?? "", coop?.name ?? "the co-op", rows.map((r) => r.listing.title), {
            carrier: labeled.shipCarrier, service: labeled.shipService, trackingNumber: labeled.trackingNumber, trackingUrl: labeled.trackingUrl,
          });
          await prisma.order.updateMany({ where: { id: { in: rows.map((r) => r.id) } }, data: { trackingEmailedAt: new Date() } });
          trackingEmailed = true;
        } catch (e) {
          console.error("Tracking email failed:", e);
        }
      }
    }
    return NextResponse.json({ status: updated.status, trackingEmailed });
  } catch (err) {
    console.error("PATCH /api/marketplace/orders/[id] error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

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
