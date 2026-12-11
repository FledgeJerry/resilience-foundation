import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { requireCoopMember } from "@/lib/coopAuth";
import { slugify } from "@/lib/slugify";

export async function GET(req: Request) {
  try {
    const session = await auth();
    if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const { searchParams } = new URL(req.url);
    const coopId = searchParams.get("coopId");
    if (!coopId) return NextResponse.json({ error: "coopId required" }, { status: 400 });

    const membership = await requireCoopMember(session.user.id, coopId);
    if (!membership) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

    const listings = await prisma.listing.findMany({
      where: { coopId },
      include: { splitRules: { orderBy: { position: "asc" } } },
      orderBy: { createdAt: "desc" },
    });

    return NextResponse.json(listings);
  } catch (err) {
    console.error("GET /api/marketplace/listings error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const session = await auth();
    if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const { coopId, title, description, type, priceCents, inventory, deliveryInstructions, weightOz } = await req.json();
    if (!coopId) return NextResponse.json({ error: "coopId required" }, { status: 400 });
    if (!title?.trim()) return NextResponse.json({ error: "title required" }, { status: 400 });
    if (!Number.isInteger(priceCents) || priceCents <= 0) {
      return NextResponse.json({ error: "priceCents must be a positive integer" }, { status: 400 });
    }

    const membership = await requireCoopMember(session.user.id, coopId);
    if (!membership) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

    const baseSlug = slugify(title) || "listing";
    let slug = baseSlug;
    let n = 1;
    while (await prisma.listing.findUnique({ where: { coopId_slug: { coopId, slug } } })) {
      slug = `${baseSlug}-${++n}`;
    }

    const listing = await prisma.listing.create({
      data: {
        coopId,
        createdById: session.user.id,
        title: title.trim(),
        slug,
        description: description?.trim() || null,
        type: type === "DIGITAL" || type === "SERVICE" ? type : "PHYSICAL",
        priceCents,
        inventory: inventory != null && Number.isInteger(inventory) ? inventory : null,
        deliveryInstructions: deliveryInstructions?.trim() || null,
        weightOz: typeof weightOz === "number" && weightOz > 0 ? weightOz : null,
      },
    });

    return NextResponse.json(listing);
  } catch (err) {
    console.error("POST /api/marketplace/listings error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
