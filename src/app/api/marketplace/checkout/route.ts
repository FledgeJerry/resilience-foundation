import { NextRequest, NextResponse } from "next/server";
import { stripe } from "@/lib/stripe";
import { prisma } from "@/lib/prisma";
import { calculateApplicationFeeCents } from "@/lib/marketplaceFee";
import { MAX_CART_LINES, MAX_LINE_QTY, MAX_NOTE_CHARS, SHIPPING_CENTS } from "@/lib/cartLimits";

function bad(error: string, status = 400) {
  return NextResponse.json({ error }, { status });
}

export async function POST(req: NextRequest) {
  try {
    const { items, pickup } = await req.json();
    if (!Array.isArray(items) || items.length === 0) return bad("Your cart is empty");
    if (items.length > MAX_CART_LINES) return bad(`A cart can hold up to ${MAX_CART_LINES} lines`);

    const lines = items.map((item) => ({
      listingId: String(item?.listingId ?? ""),
      quantity: Math.max(1, Math.min(MAX_LINE_QTY, Math.round(Number(item?.quantity)) || 1)),
      note: String(item?.note ?? "").trim().slice(0, MAX_NOTE_CHARS),
    }));

    const listings = await prisma.listing.findMany({
      where: { id: { in: lines.map((l) => l.listingId) } },
      include: { coop: true },
    });
    const byId = new Map(listings.map((l) => [l.id, l]));
    if (lines.some((l) => byId.get(l.listingId)?.status !== "ACTIVE")) {
      return bad("Something in your cart is no longer available");
    }

    const coop = listings[0].coop;
    if (listings.some((l) => l.coopId !== coop.id)) return bad("Check out with one co-op at a time");

    // The same item can be on several lines (different sizes), so check the sum.
    for (const listing of listings) {
      const wanted = lines.filter((l) => l.listingId === listing.id).reduce((sum, l) => sum + l.quantity, 0);
      if (listing.inventory != null && listing.inventory < wanted) return bad(`Not enough "${listing.title}" in stock`);
    }

    // The webhook rebuilds the order from this, at the prices actually charged.
    const metadata: Record<string, string> = {};
    lines.forEach((l, i) => {
      metadata[`i${i}`] = `${l.listingId}|${l.quantity}|${byId.get(l.listingId)!.priceCents}`;
      if (l.note) metadata[`n${i}`] = l.note;
    });

    // What shows on the payment in the Stripe Dashboard.
    const summary = lines.map((l) => `${l.quantity} × ${byId.get(l.listingId)!.title}`).join(", ");
    const description = `${coop.name} Marketplace — ${summary}`.slice(0, 1000);
    const hasPhysical = listings.some((l) => l.type === "PHYSICAL");
    const ships = hasPhysical && pickup !== true;
    if (ships) metadata.ship = String(SHIPPING_CENTS);
    if (hasPhysical && !ships) metadata.pickup = "1";

    const itemsCents = lines.reduce((sum, l) => sum + byId.get(l.listingId)!.priceCents * l.quantity, 0);
    const applicationFeeCents = calculateApplicationFeeCents(itemsCents + (ships ? SHIPPING_CENTS : 0));
    // Sales are charged on the platform account (no transfer to a co-op connected
    // account), so the money lands in the same balance the Pay button draws from.
    // The fee is no longer withheld by Stripe; it is recorded here so the payout
    // ledger still treats card processing as a co-op cost.
    metadata.fee = String(applicationFeeCents);

    const origin = req.headers.get("origin") || process.env.NEXTAUTH_URL || "https://resilience.foundation";
    const session = await stripe.checkout.sessions.create({
      payment_method_types: ["card"],
      mode: "payment",
      line_items: lines.map((l) => {
        const listing = byId.get(l.listingId)!;
        return {
          price_data: {
            currency: "usd",
            product_data: {
              name: listing.title,
              description: l.note ? `Sold by ${coop.name} — ${l.note}` : `Sold by ${coop.name}`,
            },
            unit_amount: listing.priceCents,
          },
          quantity: l.quantity,
        };
      }),
      payment_intent_data: {
        description,
        metadata: { coop: coop.name },
      },
      billing_address_collection: "auto",
      ...(ships
        ? {
            shipping_address_collection: { allowed_countries: ["US" as const] },
            shipping_options: [
              {
                shipping_rate_data: {
                  type: "fixed_amount" as const,
                  display_name: "Shipping",
                  fixed_amount: { amount: SHIPPING_CENTS, currency: "usd" },
                },
              },
            ],
          }
        : {}),
      success_url: `${origin}/marketplace/success?coop=${coop.slug}&session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${origin}/marketplace/cart`,
      metadata,
    });

    return NextResponse.json({ url: session.url });
  } catch (err) {
    console.error("POST /api/marketplace/checkout error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
