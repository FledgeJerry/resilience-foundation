import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export async function GET() {
  const listings = await prisma.listing.findMany({
    where: { status: "ACTIVE", coop: { slug: { not: null } } },
    select: {
      id: true, title: true, slug: true, priceCents: true, images: true, type: true, inventory: true,
      coop: { select: { id: true, name: true, slug: true, logoUrl: true } },
    },
    orderBy: { createdAt: "desc" },
  });

  return NextResponse.json(listings);
}
