import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { requireCoopOwner } from "@/lib/coopAuth";
import { parseDay } from "@/lib/finance";
import { importStripeCardPurchases } from "@/lib/stripeCardImport";

type Params = { params: Promise<{ coopId: string }> };

// Owner-only: pulls the Stripe card's purchases since a date into this co-op's expenses.
export async function POST(req: Request, { params }: Params) {
  try {
    const session = await auth();
    if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const { coopId } = await params;
    if (!(await requireCoopOwner(session.user.id, coopId))) return NextResponse.json({ error: "Only the co-op owner can import" }, { status: 403 });

    const body = await req.json().catch(() => ({}));
    const since = parseDay(body?.since) ?? new Date(Date.now() - 90 * 24 * 3600 * 1000);
    return NextResponse.json(await importStripeCardPurchases(coopId, session.user.id, since));
  } catch (err) {
    console.error("POST finance import stripe error:", err);
    const message = err instanceof Error ? err.message : "";
    if (/issuing/i.test(message)) {
      return NextResponse.json({ error: `Stripe says: ${message}` }, { status: 502 });
    }
    return NextResponse.json({ error: "Could not import from Stripe" }, { status: 502 });
  }
}
