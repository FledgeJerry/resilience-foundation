import { NextRequest, NextResponse } from "next/server";
import { stripe } from "@/lib/stripe";
import { prisma } from "@/lib/prisma";
import { calculateApplicationFeeCents } from "@/lib/marketplaceFee";
import { computeSplitAllocations } from "@/lib/marketplaceSplits";
import { sendOrderConfirmation, sendNewOrderNotification } from "@/lib/email";

export async function POST(req: NextRequest) {
  const sig = req.headers.get("stripe-signature");
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!secret || !sig) return NextResponse.json({ error: "Missing webhook secret" }, { status: 400 });

  const body = await req.text();
  let event: ReturnType<typeof stripe.webhooks.constructEvent>;
  try {
    event = stripe.webhooks.constructEvent(body, sig, secret);
  } catch {
    return NextResponse.json({ error: "Invalid signature" }, { status: 400 });
  }

  if (event.type === "account.updated") {
    const account = event.data.object;
    const coop = await prisma.coop.findUnique({ where: { stripeConnectAccountId: account.id } });
    if (coop) {
      const onboarded = !!account.charges_enabled;
      if (onboarded !== coop.stripeConnectOnboarded) {
        await prisma.coop.update({ where: { id: coop.id }, data: { stripeConnectOnboarded: onboarded } });
      }
    }
    return NextResponse.json({ ok: true });
  }

  if (event.type === "checkout.session.completed") {
    const rawSession = event.data.object;
    const session = await stripe.checkout.sessions.retrieve(rawSession.id, { expand: ["line_items"] });
    const { listingId } = session.metadata ?? {};
    if (!listingId) return NextResponse.json({ ok: true }); // not a marketplace checkout

    // Idempotent — skip if already recorded
    const existing = await prisma.order.findUnique({ where: { stripeSessionId: session.id } });
    if (existing) return NextResponse.json({ ok: true });

    const listing = await prisma.listing.findUnique({
      where: { id: listingId },
      include: { splitRules: true, coop: true },
    });
    if (!listing) return NextResponse.json({ ok: true });

    const quantity = session.line_items?.data?.[0]?.quantity ?? 1;
    const amountTotalCents = session.amount_total ?? 0;
    const applicationFeeCents = calculateApplicationFeeCents(amountTotalCents);
    const buyerName = session.customer_details?.name ?? "Guest";
    const buyerEmail = session.customer_details?.email ?? "";

    const order = await prisma.order.create({
      data: {
        listingId: listing.id,
        coopId: listing.coopId,
        quantity,
        unitPriceCents: listing.priceCents,
        amountTotalCents,
        applicationFeeCents,
        buyerName,
        buyerEmail,
        stripeSessionId: session.id,
        status: "PAID",
      },
    });

    if (listing.inventory != null) {
      await prisma.listing.update({
        where: { id: listing.id },
        data: { inventory: { decrement: quantity } },
      });
    }

    // Snapshot the listing's split rules into this order's allocations — bookkeeping
    // only, no money actually moves along these lines yet (see plan notes).
    if (listing.splitRules.length > 0) {
      const allocations = computeSplitAllocations(listing.splitRules, listing.priceCents, quantity);
      await prisma.orderSplitAllocation.createMany({
        data: allocations.map((a) => ({ ...a, orderId: order.id })),
      });
    }

    if (buyerEmail) {
      await sendOrderConfirmation(buyerEmail, buyerName, listing, order).catch(() => {});
    }
    if (listing.coop.contactEmail) {
      await sendNewOrderNotification(listing.coop.contactEmail, listing, { ...order, buyerName, buyerEmail }).catch(() => {});
    }
  }

  return NextResponse.json({ ok: true });
}
