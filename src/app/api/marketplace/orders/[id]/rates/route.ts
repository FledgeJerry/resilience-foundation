import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { requireCoopMember } from "@/lib/coopAuth";
import { easypost, EasyPostError, isTestKey } from "@/lib/easypost";
import { groupWeightOz, parseAddress, PARCEL_INCHES, shipmentGroup } from "@/lib/shipping";

type Params = { params: Promise<{ id: string }> };
type Rate = { id: string; carrier: string; service: string; rate: string; delivery_days: number | null };
type Shipment = { id: string; rates: Rate[]; messages?: { carrier?: string; message?: string }[] };

// Creates an EasyPost shipment for the order (a whole cart checkout ships as one
// box) and returns USPS prices. Nothing is bought until the label route runs.
export async function POST(_req: Request, { params }: Params) {
  try {
    const session = await auth();
    if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const { id } = await params;
    const group = await shipmentGroup(id);
    if (!group) return NextResponse.json({ error: "Not found" }, { status: 404 });
    const { order, rows, coop } = group;
    if (!(await requireCoopMember(session.user.id, order.coopId))) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

    if (order.pickup || !order.shippingAddress) return NextResponse.json({ error: "This order has no shipping address (local pickup or in person)" }, { status: 400 });
    if (order.status !== "PAID" && order.status !== "FULFILLED") return NextResponse.json({ error: "Only paid orders can be shipped" }, { status: 400 });
    if (rows.some((r) => r.trackingNumber)) return NextResponse.json({ error: "A label has already been bought for this order" }, { status: 400 });

    if (!coop.shipFromStreet || !coop.shipFromCity || !coop.shipFromState || !coop.shipFromZip) {
      return NextResponse.json({ error: "Add the co-op's ship-from address on the Storefront tab first" }, { status: 400 });
    }
    const to = parseAddress(order.shippingAddress, order.buyerName ?? "");
    if (!to) return NextResponse.json({ error: "Couldn't read the buyer's address. Check it on the order." }, { status: 400 });
    const weight = groupWeightOz(rows);
    if ("error" in weight) return NextResponse.json({ error: weight.error }, { status: 400 });

    const shipment = await easypost<Shipment>("/shipments", {
      body: {
        shipment: {
          reference: order.id,
          to_address: { name: to.name, street1: to.street1, street2: to.street2, city: to.city, state: to.state, zip: to.zip, country: to.country, email: order.buyerEmail || undefined },
          from_address: {
            name: coop.shipFromName || coop.name, street1: coop.shipFromStreet, city: coop.shipFromCity,
            state: coop.shipFromState, zip: coop.shipFromZip, country: "US", phone: coop.shipFromPhone || undefined,
          },
          parcel: { ...PARCEL_INCHES, weight: weight.weightOz },
          options: { label_format: "PDF", label_size: "4x6" },
        },
      },
    });

    const rates = shipment.rates
      .filter((r) => r.carrier === "USPS")
      .map((r) => ({ id: r.id, service: r.service.replace(/([a-z])([A-Z])/g, "$1 $2"), cents: Math.round(Number(r.rate) * 100), days: r.delivery_days }))
      .sort((a, b) => a.cents - b.cents);
    if (!rates.length) {
      const why = shipment.messages?.map((m) => m.message).filter(Boolean).join("; ");
      return NextResponse.json({ error: `No USPS rates came back${why ? `: ${why}` : ""}` }, { status: 400 });
    }

    return NextResponse.json({ shipmentId: shipment.id, weightOz: weight.weightOz, test: isTestKey(), rates });
  } catch (err) {
    console.error("POST orders/[id]/rates error:", err);
    if (err instanceof EasyPostError) return NextResponse.json({ error: err.message }, { status: 502 });
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
