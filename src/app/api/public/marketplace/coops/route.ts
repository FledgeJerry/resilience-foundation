import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export async function GET() {
  const coops = await prisma.coop.findMany({
    where: { slug: { not: null }, listings: { some: { status: "ACTIVE" } } },
    select: {
      id: true, name: true, slug: true, tagline: true, logoUrl: true,
      listings: { where: { status: "ACTIVE" }, select: { id: true } },
    },
    orderBy: { name: "asc" },
  });

  return NextResponse.json(
    coops.map(({ listings, ...c }) => ({ ...c, listingCount: listings.length }))
  );
}
