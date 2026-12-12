import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { requireCoopMember } from "@/lib/coopAuth";
import { readTime } from "@/lib/timeInput";

type Params = { params: Promise<{ id: string }> };

// Your own entries, or any entry if you own the co-op.
async function load(id: string, userId: string) {
  const entry = await prisma.timeEntry.findUnique({ where: { id } });
  if (!entry) return { status: 404 as const };
  const membership = await requireCoopMember(userId, entry.coopId);
  if (!membership) return { status: 403 as const };
  if (membership.role !== "OWNER" && entry.userId !== userId) return { status: 403 as const };
  return { entry };
}

export async function PATCH(req: Request, { params }: Params) {
  try {
    const session = await auth();
    if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const found = await load((await params).id, session.user.id);
    if ("status" in found) return NextResponse.json({ error: found.status === 404 ? "Not found" : "Forbidden" }, { status: found.status });
    const parsed = readTime(await req.json());
    if ("error" in parsed) return NextResponse.json({ error: parsed.error }, { status: 400 });
    return NextResponse.json(await prisma.timeEntry.update({ where: { id: found.entry.id }, data: parsed.data }));
  } catch (err) {
    console.error("PATCH finance time error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

export async function DELETE(_req: Request, { params }: Params) {
  try {
    const session = await auth();
    if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const found = await load((await params).id, session.user.id);
    if ("status" in found) return NextResponse.json({ error: found.status === 404 ? "Not found" : "Forbidden" }, { status: found.status });
    await prisma.timeEntry.delete({ where: { id: found.entry.id } });
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("DELETE finance time error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
