import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { requireCoopMember } from "@/lib/coopAuth";

type Params = { params: Promise<{ id: string }> };

type SplitInput = { payeeId?: string; isWorker?: boolean; unitType: "PERCENT" | "FIXED_CENTS"; value: number };

// Replaces every split rule on the listing in one shot — simplest model for a small,
// rarely-edited set of rules per listing (no partial add/remove endpoints needed).
export async function PUT(req: Request, { params }: Params) {
  try {
    const session = await auth();
    if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const { id } = await params;
    const listing = await prisma.listing.findUnique({ where: { id } });
    if (!listing) return NextResponse.json({ error: "Not found" }, { status: 404 });

    const membership = await requireCoopMember(session.user.id, listing.coopId);
    if (!membership) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

    const { rules } = (await req.json()) as { rules: SplitInput[] };
    if (!Array.isArray(rules)) return NextResponse.json({ error: "rules must be an array" }, { status: 400 });

    const payees = await prisma.payee.findMany({ where: { coopId: listing.coopId } });
    const names = new Map(payees.map((p) => [p.id, p.name]));

    for (const r of rules) {
      if (!r.isWorker && !names.has(r.payeeId ?? "")) return NextResponse.json({ error: "Choose a payee for every split" }, { status: 400 });
      if (r.unitType !== "PERCENT" && r.unitType !== "FIXED_CENTS") {
        return NextResponse.json({ error: "unitType must be PERCENT or FIXED_CENTS" }, { status: 400 });
      }
      if (!Number.isInteger(r.value) || r.value < 0) {
        return NextResponse.json({ error: "value must be a non-negative integer" }, { status: 400 });
      }
    }

    if (rules.filter((r) => r.isWorker).length > 1) {
      return NextResponse.json({ error: "An item can have only one Worker share" }, { status: 400 });
    }

    await prisma.$transaction([
      prisma.splitRule.deleteMany({ where: { listingId: id } }),
      ...(rules.length > 0
        ? [
            prisma.splitRule.createMany({
              data: rules.map((r, i) => ({
                listingId: id,
                label: r.isWorker ? "Worker" : names.get(r.payeeId!)!,
                payeeId: r.isWorker ? null : r.payeeId,
                isWorker: !!r.isWorker,
                unitType: r.unitType,
                value: r.value,
                position: i,
              })),
            }),
          ]
        : []),
    ]);

    const updated = await prisma.splitRule.findMany({ where: { listingId: id }, orderBy: { position: "asc" } });
    return NextResponse.json(updated);
  } catch (err) {
    console.error("PUT /api/marketplace/listings/[id]/splits error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
