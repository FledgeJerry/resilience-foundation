import { NextRequest, NextResponse } from "next/server";
import { stripe } from "@/lib/stripe";
import { prisma } from "@/lib/prisma";
import { calculateApplicationFeeCents } from "@/lib/marketplaceFee";

export async function POST(req: NextRequest) {
  try {
    const { listingId, quantity = 1 } = await req.json();
    if (!listingId) return NextResponse.json({ error: "listingId required" }, { status: 400 });

    const listing = await prisma.listing.findUnique({ where: { id: listingId }, include: { coop: true } });
    if (!listing) return NextResponse.json({ error: "Listing not found" }, { status: 404 });
    if (listing.status !== "ACTIVE") {
      return NextResponse.json({ error: "This listing is not available" }, { status: 400 });
    }
    if (!listing.coop.stripeConnectAccountId || !listing.coop.stripeConnectOnboarded) {
      return NextResponse.json({ error: "This co-op hasn't finished setting up payouts yet" }, { status: 400 });
    }

    const qty = Math.max(1, Math.min(20, Math.round(Number(quantity))));
    if (listing.inventory != null && listing.inventory < qty) {
      return NextResponse.json({ error: "Not enough in stock" }, { status: 400 });
    }

    const amountTotalCents = listing.priceCents * qty;
    const applicationFeeCents = calculateApplicationFeeCents(amountTotalCents);

    const origin = req.headers.get("origin") || process.env.NEXTAUTH_URL || "https://resilience.foundation";
    const session = await stripe.checkout.sessions.create({
      payment_method_types: ["card"],
      mode: "payment",
      line_items: [
        {
          price_data: {
            currency: "usd",
            product_data: { name: listing.title, description: `Sold by ${listing.coop.name}` },
            unit_amount: listing.priceCents,
          },
          quantity: qty,
        },
      ],
      payment_intent_data: {
        transfer_data: { destination: listing.coop.stripeConnectAccountId },
        ...(applicationFeeCents > 0 ? { application_fee_amount: applicationFeeCents } : {}),
      },
      billing_address_collection: "auto",
      success_url: `${origin}/marketplace/success?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${origin}/marketplace/${listing.coop.slug}/${listing.slug}`,
      metadata: { listingId: listing.id },
    });

    return NextResponse.json({ url: session.url });
  } catch (err) {
    console.error("POST /api/marketplace/checkout error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
