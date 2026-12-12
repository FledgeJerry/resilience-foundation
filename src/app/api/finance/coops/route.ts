import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

// Every co-op, for the read-only books browser. Signed-in users only.
export async function GET() {
  try {
    const session = await auth();
    if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const [coops, mine] = await Promise.all([
      prisma.coop.findMany({ select: { id: true, name: true, tagline: true, logoUrl: true }, orderBy: { name: "asc" } }),
      prisma.coopMember.findMany({ where: { userId: session.user.id }, select: { coopId: true } }),
    ]);
    const memberOf = new Set(mine.map((m) => m.coopId));
    return NextResponse.json(coops.map((c) => ({ ...c, isMember: memberOf.has(c.id) })));
  } catch (err) {
    console.error("GET finance coops error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
