import { NextResponse } from "next/server";
import { randomUUID } from "crypto";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import Stripe from "stripe";
import { stripe } from "@/lib/stripe";
import { requireCoopOwner } from "@/lib/coopAuth";

type Params = { params: Promise<{ coopId: string; payeeId: string }> };

// Pays everything currently owed to one payee in a single Stripe transfer, from the
// platform balance to the account holder's own Stripe account.
export async function POST(_req: Request, { params }: Params) {
  try {
    const session = await auth();
    if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const { coopId, payeeId } = await params;
    if (!(await requireCoopOwner(session.user.id, coopId))) {
      return NextResponse.json({ error: "Only the co-op owner can send payments" }, { status: 403 });
    }

    const payee = await prisma.payee.findFirst({ where: { id: payeeId, coopId }, include: { holderUser: true } });
    if (!payee) return NextResponse.json({ error: "Payee not found" }, { status: 404 });
    const holder = payee.holderUser;
    if (!holder) return NextResponse.json({ error: `${payee.name} has no account holder` }, { status: 400 });
    if (!holder.stripeAccountId) return NextResponse.json({ error: `${holder.name || holder.email} hasn't set up their Stripe account` }, { status: 400 });

    // Ask Stripe directly rather than trusting our stored flag.
    const account = await stripe.accounts.retrieve(holder.stripeAccountId);
    if (!account.payouts_enabled || account.capabilities?.transfers !== "active") {
      return NextResponse.json({ error: `${holder.name || holder.email}'s Stripe account isn't ready to receive money yet` }, { status: 400 });
    }

    const rows = await prisma.orderSplitAllocation.findMany({
      where: { payeeId, paidOut: false, amountCents: { gt: 0 }, order: { coopId, status: { notIn: ["REFUNDED", "CANCELLED"] } } },
      orderBy: { id: "asc" },
    });
    const amountCents = rows.reduce((sum, r) => sum + r.amountCents, 0);
    if (!rows.length || amountCents <= 0) return NextResponse.json({ error: "Nothing is owed to this payee" }, { status: 400 });

    // Claim the rows first so a second click can't pay them again.
    const ids = rows.map((r) => r.id);
    const claimed = await prisma.orderSplitAllocation.updateMany({
      where: { id: { in: ids }, paidOut: false },
      data: { paidOut: true, paidOutAt: new Date() },
    });
    if (claimed.count !== ids.length) {
      await prisma.orderSplitAllocation.updateMany({ where: { id: { in: ids }, stripeTransferId: null }, data: { paidOut: false, paidOutAt: null } });
      return NextResponse.json({ error: "These rows changed while paying. Refresh and try again." }, { status: 409 });
    }

    let transferId: string;
    try {
      const transfer = await stripe.transfers.create(
        {
          amount: amountCents,
          currency: "usd",
          destination: holder.stripeAccountId,
          description: `Resilience Foundation marketplace payout: ${payee.name}`,
          transfer_group: `payee_${payee.id}`,
          metadata: { payeeId: payee.id, payee: payee.name, coopId, rows: String(ids.length) },
        },
        // A fresh key per attempt: Stripe replays a failed attempt's error for 24 hours
        // under the same key, which would block a retry after a top-up. Double payment
        // is prevented by the row claim above instead.
        { idempotencyKey: `pay-${randomUUID()}` },
      );
      transferId = transfer.id;
    } catch (err) {
      console.error("Payee transfer failed:", err);
      const message = err instanceof Error ? err.message : "Stripe refused the transfer";
      // If we never heard back, the transfer may have gone through. Leave the rows marked
      // paid rather than risk paying twice; the owner checks Stripe and fixes by hand.
      if (err instanceof Stripe.errors.StripeConnectionError) {
        return NextResponse.json({ error: `No answer from Stripe, so these rows were left marked paid. Check Transfers in the Stripe dashboard before trying again. (${message})` }, { status: 502 });
      }
      await prisma.orderSplitAllocation.updateMany({ where: { id: { in: ids } }, data: { paidOut: false, paidOutAt: null } });
      return NextResponse.json({ error: `Stripe: ${message}` }, { status: 502 });
    }

    await prisma.orderSplitAllocation.updateMany({ where: { id: { in: ids } }, data: { stripeTransferId: transferId } });
    console.log(`Paid ${amountCents}c to payee ${payee.id} via ${transferId} (${ids.length} rows, by ${session.user.id})`);
    return NextResponse.json({ ok: true, transferId, amountCents, rows: ids.length });
  } catch (err) {
    console.error("POST payees/[payeeId]/pay error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
