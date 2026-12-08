import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { requireCoopMember } from "@/lib/coopAuth";
import { computeSplitAllocations } from "@/lib/marketplaceSplits";
import { MAX_NOTE_CHARS } from "@/lib/cartLimits";
import { assignWorkers } from "@/lib/workerShare";

type Params = { params: Promise<{ id: string }> };

// Records a sale made in person (cash, Venmo, at a market table, etc.) — no Stripe
// session involved. Same bookkeeping as an online sale: decrements inventory and
// snapshots the split allocations, so the ledger stays accurate either way.
export async function POST(req: Request, { params }: Params) {
  try {
    const session = await auth();
    if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const { id } = await params;
    const listing = await prisma.listing.findUnique({ where: { id }, include: { splitRules: true } });
    if (!listing) return NextResponse.json({ error: "Not found" }, { status: 404 });

    const membership = await requireCoopMember(session.user.id, listing.coopId);
    if (!membership) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

    const { quantity = 1, buyerName, note, workerPayeeId } = await req.json();
    const qty = Math.max(1, Math.min(999, Math.round(Number(quantity))));
    if (listing.inventory != null && listing.inventory < qty) {
      return NextResponse.json({ error: "Not enough in stock" }, { status: 400 });
    }

    const amountTotalCents = listing.priceCents * qty;

    const order = await prisma.order.create({
      data: {
        listingId: listing.id,
        coopId: listing.coopId,
        quantity: qty,
        unitPriceCents: listing.priceCents,
        amountTotalCents,
        applicationFeeCents: 0,
        channel: "MANUAL",
        buyerName: buyerName?.trim() || null,
        note: String(note ?? "").trim().slice(0, MAX_NOTE_CHARS) || null,
        status: "PAID",
      },
    });

    if (listing.inventory != null) {
      await prisma.listing.update({ where: { id: listing.id }, data: { inventory: { decrement: qty } } });
    }

    if (listing.splitRules.length > 0) {
      const allocations = computeSplitAllocations(listing.splitRules, listing.priceCents, qty);
      await prisma.orderSplitAllocation.createMany({
        data: allocations.map((a) => ({ ...a, orderId: order.id })),
      });
    }

    // The sale is already recorded; if naming the worker fails it can be done
    // from the Orders tab.
    if (workerPayeeId && listing.splitRules.some((r) => r.isWorker)) {
      await assignWorkers(order.id, [{ payeeId: String(workerPayeeId), quantity: qty }], membership.role === "OWNER");
    }

    return NextResponse.json(order);
  } catch (err) {
    console.error("POST /api/marketplace/listings/[id]/manual-sale error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
