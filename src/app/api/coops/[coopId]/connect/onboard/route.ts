import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { stripe } from "@/lib/stripe";
import { requireCoopOwner } from "@/lib/coopAuth";

type Params = { params: Promise<{ coopId: string }> };

export async function POST(req: Request, { params }: Params) {
  try {
    const session = await auth();
    if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const { coopId } = await params;
    const owner = await requireCoopOwner(session.user.id, coopId);
    if (!owner) return NextResponse.json({ error: "Only the co-op owner can set up payouts" }, { status: 403 });

    const coop = await prisma.coop.findUnique({ where: { id: coopId } });
    if (!coop) return NextResponse.json({ error: "Co-op not found" }, { status: 404 });

    let accountId = coop.stripeConnectAccountId;
    if (!accountId) {
      const account = await stripe.accounts.create({
        type: "express",
        email: coop.contactEmail ?? session.user.email ?? undefined,
        capabilities: {
          card_payments: { requested: true },
          transfers: { requested: true },
        },
      });
      accountId = account.id;
      await prisma.coop.update({ where: { id: coopId }, data: { stripeConnectAccountId: accountId } });
    }

    const origin = req.headers.get("origin") || process.env.NEXTAUTH_URL || "https://resilience.foundation";
    const accountLink = await stripe.accountLinks.create({
      account: accountId,
      refresh_url: `${origin}/marketplace/manage?coopId=${coopId}&onboarding=retry`,
      return_url: `${origin}/marketplace/manage?coopId=${coopId}&onboarding=complete`,
      type: "account_onboarding",
    });

    return NextResponse.json({ url: accountLink.url });
  } catch (err) {
    console.error("POST /api/coops/[coopId]/connect/onboard error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
