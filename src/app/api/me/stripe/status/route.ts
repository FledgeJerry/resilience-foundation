import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { stripe } from "@/lib/stripe";

// Checks the member's account with Stripe directly, so the page is right as soon as
// they return from onboarding, without waiting on a webhook.
export async function GET() {
  try {
    const session = await auth();
    if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const user = await prisma.user.findUnique({ where: { id: session.user.id } });
    if (!user?.stripeAccountId) return NextResponse.json({ started: false, ready: false });

    const account = await stripe.accounts.retrieve(user.stripeAccountId);
    const ready = !!account.payouts_enabled && account.capabilities?.transfers === "active";
    if (ready !== user.stripePayoutsReady) {
      await prisma.user.update({ where: { id: user.id }, data: { stripePayoutsReady: ready } });
    }
    return NextResponse.json({ started: true, ready });
  } catch (err) {
    console.error("GET /api/me/stripe/status error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
