import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { requireCoopMember } from "@/lib/coopAuth";
import { easypost, EasyPostError } from "@/lib/easypost";
import { shipmentGroup } from "@/lib/shipping";

type Params = { params: Promise<{ id: string }> };
type Bought = {
  id: string; tracking_code: string | null;
  tracker?: { public_url?: string } | null;
  postage_label?: { label_url?: string; label_pdf_url?: string } | null;
  selected_rate?: { carrier: string; service: string; rate: string } | null;
};
type ShipmentCheck = { reference?: string; rates: { id: string }[] };

// Buys the label for a rate chosen from the rates route. This spends real postage
// on a live EasyPost key, so it refuses anything it can't tie back to this order.
export async function POST(req: Request, { params }: Params) {
  try {
    const session = await auth();
    if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const { id } = await params;
    const group = await shipmentGroup(id);
    if (!group) return NextResponse.json({ error: "Not found" }, { status: 404 });
    const { order, rows } = group;
    if (!(await requireCoopMember(session.user.id, order.coopId))) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    if (rows.some((r) => r.trackingNumber || r.labelBoughtAt)) return NextResponse.json({ error: "A label has already been bought for this order" }, { status: 400 });

    const { shipmentId, rateId } = await req.json();
    if (typeof shipmentId !== "string" || typeof rateId !== "string") return NextResponse.json({ error: "shipmentId and rateId required" }, { status: 400 });

    const check = await easypost<ShipmentCheck>(`/shipments/${shipmentId}`);
    if (check.reference !== order.id || !check.rates.some((r) => r.id === rateId)) {
      return NextResponse.json({ error: "That rate doesn't belong to this order. Get rates again." }, { status: 400 });
    }

    // Claim the order first so a double click can't buy two labels.
    const ids = rows.map((r) => r.id);
    const claimed = await prisma.order.updateMany({ where: { id: { in: ids }, labelBoughtAt: null }, data: { labelBoughtAt: new Date() } });
    if (claimed.count !== ids.length) return NextResponse.json({ error: "A label is already being bought for this order" }, { status: 409 });

    let bought: Bought;
    try {
      bought = await easypost<Bought>(`/shipments/${shipmentId}/buy`, { body: { rate: { id: rateId } } });
    } catch (err) {
      await prisma.order.updateMany({ where: { id: { in: ids } }, data: { labelBoughtAt: null } });
      throw err;
    }

    const data = {
      easypostShipmentId: bought.id,
      shipCarrier: bought.selected_rate?.carrier ?? "USPS",
      shipService: bought.selected_rate?.service ?? null,
      trackingNumber: bought.tracking_code,
      trackingUrl: bought.tracker?.public_url ?? null,
      labelUrl: bought.postage_label?.label_pdf_url ?? bought.postage_label?.label_url ?? null,
      labelCostCents: bought.selected_rate ? Math.round(Number(bought.selected_rate.rate) * 100) : null,
    };
    await prisma.order.updateMany({ where: { id: { in: ids } }, data });
    console.log(`Bought label ${bought.id} (${data.labelCostCents}c) for order ${order.id} by ${session.user.id}`);
    return NextResponse.json({ ...data, labelBoughtAt: new Date().toISOString() });
  } catch (err) {
    console.error("POST orders/[id]/label error:", err);
    if (err instanceof EasyPostError) return NextResponse.json({ error: err.message }, { status: 502 });
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
