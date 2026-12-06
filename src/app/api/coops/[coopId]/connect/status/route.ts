import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { stripe } from "@/lib/stripe";
import { requireCoopOwner } from "@/lib/coopAuth";

type Params = { params: Promise<{ coopId: string }> };

// Re-checks the connected account with Stripe directly — a fallback for when the
// account.updated webhook hasn't landed yet (e.g. right after the owner returns
// from the Stripe-hosted onboarding flow).
export async function GET(_req: Request, { params }: Params) {
  try {
    const session = await auth();
    if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const { coopId } = await params;
    const owner = await requireCoopOwner(session.user.id, coopId);
    if (!owner) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

    const coop = await prisma.coop.findUnique({ where: { id: coopId } });
    if (!coop) return NextResponse.json({ error: "Co-op not found" }, { status: 404 });
    if (!coop.stripeConnectAccountId) {
      return NextResponse.json({ onboarded: false, accountId: null });
    }

    const account = await stripe.accounts.retrieve(coop.stripeConnectAccountId);
    const onboarded = !!account.charges_enabled;
    if (onboarded !== coop.stripeConnectOnboarded) {
      await prisma.coop.update({ where: { id: coopId }, data: { stripeConnectOnboarded: onboarded } });
    }

    return NextResponse.json({ onboarded, accountId: coop.stripeConnectAccountId });
  } catch (err) {
    console.error("GET /api/coops/[coopId]/connect/status error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
