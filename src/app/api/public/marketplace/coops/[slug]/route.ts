import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

type Params = { params: Promise<{ slug: string }> };

export async function GET(_req: Request, { params }: Params) {
  const { slug } = await params;

  const coop = await prisma.coop.findUnique({
    where: { slug },
    select: {
      id: true, name: true, slug: true, tagline: true, logoUrl: true,
      listings: {
        where: { status: "ACTIVE" },
        select: { id: true, title: true, slug: true, description: true, priceCents: true, images: true, type: true, inventory: true },
        orderBy: { createdAt: "desc" },
      },
    },
  });

  if (!coop) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json(coop);
}
