import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { stripe } from "@/lib/stripe";

// Starts (or resumes) the signed-in member's own Stripe onboarding. Members only
// ever receive money, so the account asks for the transfers capability alone.
export async function POST(req: Request) {
  try {
    const session = await auth();
    if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const user = await prisma.user.findUnique({ where: { id: session.user.id } });
    if (!user) return NextResponse.json({ error: "User not found" }, { status: 404 });

    let accountId = user.stripeAccountId;
    if (!accountId) {
      const account = await stripe.accounts.create({
        type: "express",
        country: "US",
        email: user.email,
        capabilities: { transfers: { requested: true } },
      });
      accountId = account.id;
      await prisma.user.update({ where: { id: user.id }, data: { stripeAccountId: accountId } });
    }

    const origin = req.headers.get("origin") || process.env.NEXTAUTH_URL || "https://resilience.foundation";
    const link = await stripe.accountLinks.create({
      account: accountId,
      refresh_url: `${origin}/marketplace/manage?tab=payouts&memberPayout=retry`,
      return_url: `${origin}/marketplace/manage?tab=payouts&memberPayout=complete`,
      type: "account_onboarding",
    });
    return NextResponse.json({ url: link.url });
  } catch (err) {
    console.error("POST /api/me/stripe/onboard error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
