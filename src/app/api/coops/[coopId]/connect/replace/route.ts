import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { requireCoopOwner } from "@/lib/coopAuth";

type Params = { params: Promise<{ coopId: string }> };

// Detaches the co-op's current Stripe account so the owner can onboard a different
// one (e.g. the LLC's). The old account is untouched at Stripe. Until the new one
// finishes onboarding, online checkout for this co-op is off.
export async function POST(_req: Request, { params }: Params) {
  try {
    const session = await auth();
    if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const { coopId } = await params;
    if (!(await requireCoopOwner(session.user.id, coopId))) {
      return NextResponse.json({ error: "Only the co-op owner can replace the Stripe account" }, { status: 403 });
    }

    const coop = await prisma.coop.findUnique({ where: { id: coopId } });
    if (!coop) return NextResponse.json({ error: "Co-op not found" }, { status: 404 });
    if (!coop.stripeConnectAccountId) return NextResponse.json({ error: "No Stripe account is connected" }, { status: 400 });

    console.log(`Co-op ${coopId} detached Stripe account ${coop.stripeConnectAccountId} (by ${session.user.id})`);
    await prisma.coop.update({ where: { id: coopId }, data: { stripeConnectAccountId: null, stripeConnectOnboarded: false } });
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("POST /api/coops/[coopId]/connect/replace error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
