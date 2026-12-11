import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { requireCoopMember } from "@/lib/coopAuth";

type Params = { params: Promise<{ id: string }> };

export async function PATCH(req: Request, { params }: Params) {
  try {
    const session = await auth();
    if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const { id } = await params;
    const listing = await prisma.listing.findUnique({ where: { id } });
    if (!listing) return NextResponse.json({ error: "Not found" }, { status: 404 });

    const membership = await requireCoopMember(session.user.id, listing.coopId);
    if (!membership) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

    const body = await req.json();
    const { title, description, type, priceCents, inventory, deliveryInstructions, status, images, weightOz } = body;

    if (title !== undefined && !String(title).trim()) {
      return NextResponse.json({ error: "Title is required" }, { status: 400 });
    }
    if (priceCents !== undefined && (!Number.isInteger(priceCents) || priceCents <= 0)) {
      return NextResponse.json({ error: "Enter a valid price" }, { status: 400 });
    }

    const updated = await prisma.listing.update({
      where: { id },
      data: {
        ...(title !== undefined && { title: String(title).trim() }),
        ...(description !== undefined && { description: description?.trim() || null }),
        ...(type !== undefined && { type }),
        ...(priceCents !== undefined && { priceCents }),
        ...(inventory !== undefined && { inventory: inventory === null ? null : Number(inventory) }),
        ...(deliveryInstructions !== undefined && { deliveryInstructions: deliveryInstructions?.trim() || null }),
        ...(status !== undefined && { status }),
        ...(images !== undefined && { images }),
        ...(weightOz !== undefined && { weightOz: typeof weightOz === "number" && weightOz > 0 ? weightOz : null }),
      },
    });

    return NextResponse.json(updated);
  } catch (err) {
    console.error("PATCH /api/marketplace/listings/[id] error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

export async function DELETE(_req: Request, { params }: Params) {
  try {
    const session = await auth();
    if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const { id } = await params;
    const listing = await prisma.listing.findUnique({ where: { id } });
    if (!listing) return NextResponse.json({ error: "Not found" }, { status: 404 });

    const membership = await requireCoopMember(session.user.id, listing.coopId);
    if (!membership) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

    const orderCount = await prisma.order.count({ where: { listingId: id } });
    if (orderCount > 0) {
      return NextResponse.json(
        { error: "This listing has orders on it — archive it instead of deleting" },
        { status: 400 }
      );
    }

    await prisma.listing.delete({ where: { id } });
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("DELETE /api/marketplace/listings/[id] error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
