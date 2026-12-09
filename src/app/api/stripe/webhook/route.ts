import { NextRequest, NextResponse } from "next/server";
import { stripe } from "@/lib/stripe";
import { prisma } from "@/lib/prisma";
import { computeSplitAllocations } from "@/lib/marketplaceSplits";
import { sendOrderConfirmation, sendNewOrderNotification, type OrderEmailItem } from "@/lib/email";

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
    const member = await prisma.user.findUnique({ where: { stripeAccountId: account.id } });
    if (member) {
      const ready = !!account.payouts_enabled && account.capabilities?.transfers === "active";
      if (ready !== member.stripePayoutsReady) {
        await prisma.user.update({ where: { id: member.id }, data: { stripePayoutsReady: ready } });
      }
    }
    return NextResponse.json({ ok: true });
  }

  if (event.type === "checkout.session.completed") {
    await recordCheckout(event.data.object);
  }

  return NextResponse.json({ ok: true });
}

type CheckoutSession = Omit<Awaited<ReturnType<typeof stripe.checkout.sessions.retrieve>>, "lastResponse">;
type PaidLine = { listingId: string; quantity: number; unitPriceCents: number | null; note: string | null };

async function paidLines(session: CheckoutSession): Promise<PaidLine[]> {
  const metadata = session.metadata ?? {};

  const lines: PaidLine[] = [];
  for (let i = 0; metadata[`i${i}`]; i++) {
    const [listingId, quantity, price] = metadata[`i${i}`].split("|");
    lines.push({ listingId, quantity: Number(quantity), unitPriceCents: Number(price), note: metadata[`n${i}`] ?? null });
  }
  if (lines.length) return lines;

  // Checkouts opened before the cart shipped carry a single listingId.
  if (!metadata.listingId) return []; // not a marketplace checkout
  const full = await stripe.checkout.sessions.retrieve(session.id, { expand: ["line_items"] });
  return [{ listingId: metadata.listingId, quantity: full.line_items?.data?.[0]?.quantity ?? 1, unitPriceCents: null, note: null }];
}

// Where Stripe puts the address depends on the webhook's API version.
function shippingAddressOf(session: CheckoutSession): string | null {
  const legacy = (session as { shipping_details?: NonNullable<CheckoutSession["collected_information"]>["shipping_details"] }).shipping_details;
  const details = session.collected_information?.shipping_details ?? legacy;
  if (!details?.address) return null;
  const { line1, line2, city, state, postal_code, country } = details.address;
  const region = [state, postal_code].filter(Boolean).join(" ");
  return [details.name, line1, line2, [city, region].filter(Boolean).join(", "), country].filter(Boolean).join("\n");
}

async function recordCheckout(session: CheckoutSession) {
  const lines = await paidLines(session);
  if (!lines.length) return;

  // Idempotent — skip if already recorded
  if (await prisma.order.findFirst({ where: { stripeSessionId: session.id } })) return;

  const listings = await prisma.listing.findMany({
    where: { id: { in: lines.map((l) => l.listingId) } },
    include: { splitRules: true, coop: true },
  });
  const byId = new Map(listings.map((l) => [l.id, l]));

  const buyerName = session.customer_details?.name ?? "Guest";
  const buyerEmail = session.customer_details?.email ?? "";
  const shippingAddress = shippingAddressOf(session);
  const shippingCents = Number(session.metadata?.ship ?? 0);
  const pickup = session.metadata?.pickup === "1";
  const feeCents = Number(session.metadata?.fee ?? 0); // what was actually withheld
  const items: OrderEmailItem[] = [];

  // All lines or none, so a Stripe retry never finds half an order.
  await prisma.$transaction(async (tx) => {
    for (const [lineIndex, line] of lines.entries()) {
      const listing = byId.get(line.listingId);
      if (!listing) continue;

      const unitPriceCents = line.unitPriceCents ?? listing.priceCents;
      const amountTotalCents = unitPriceCents * line.quantity;

      const order = await tx.order.create({
        data: {
          listingId: listing.id,
          coopId: listing.coopId,
          quantity: line.quantity,
          unitPriceCents,
          amountTotalCents,
          applicationFeeCents: items.length === 0 ? feeCents : 0,
          buyerName,
          buyerEmail,
          shippingAddress,
          shippingCents: items.length === 0 ? shippingCents : 0,
          pickup,
          stripeSessionId: session.id,
          lineIndex,
          note: line.note,
          status: "PAID",
        },
      });

      if (listing.inventory != null) {
        await tx.listing.update({ where: { id: listing.id }, data: { inventory: { decrement: line.quantity } } });
      }

      // Snapshot the listing's split rules into this order's allocations — bookkeeping
      // only, no money actually moves along these lines yet (see plan notes).
      if (listing.splitRules.length > 0) {
        const allocations = computeSplitAllocations(listing.splitRules, unitPriceCents, line.quantity);
        await tx.orderSplitAllocation.createMany({
          data: allocations.map((a) => ({ ...a, orderId: order.id })),
        });
      }

      items.push({ title: listing.title, quantity: line.quantity, amountTotalCents, note: line.note, noSplit: listing.splitRules.length === 0 });
    }
  });

  const coop = listings[0]?.coop;
  if (!coop || !items.length) return;
  if (buyerEmail) {
    await sendOrderConfirmation(buyerEmail, buyerName, coop.name, items, { shippingAddress, shippingCents, pickup }).catch(() => {});
  }
  if (coop.contactEmail) {
    await sendNewOrderNotification(coop.contactEmail, { name: buyerName, email: buyerEmail }, items, { shippingAddress, shippingCents, pickup }).catch(() => {});
  }
}
