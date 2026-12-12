import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { requireCoopMember } from "@/lib/coopAuth";
import { readExpense } from "@/lib/expenseInput";

type Params = { params: Promise<{ id: string }> };

// The person who added an expense, or a co-op owner, can change or remove it.
async function load(id: string, userId: string) {
  const expense = await prisma.expense.findUnique({ where: { id } });
  if (!expense) return { status: 404 as const };
  const membership = await requireCoopMember(userId, expense.coopId);
  if (!membership) return { status: 403 as const };
  if (membership.role !== "OWNER" && expense.createdById !== userId) return { status: 403 as const };
  return { expense };
}

export async function PATCH(req: Request, { params }: Params) {
  try {
    const session = await auth();
    if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const found = await load((await params).id, session.user.id);
    if ("status" in found) return NextResponse.json({ error: found.status === 404 ? "Not found" : "Forbidden" }, { status: found.status });

    const parsed = readExpense(await req.json());
    if ("error" in parsed) return NextResponse.json({ error: parsed.error }, { status: 400 });
    if (parsed.data.listingId) {
      const listing = await prisma.listing.findFirst({ where: { id: parsed.data.listingId, coopId: found.expense.coopId } });
      if (!listing) return NextResponse.json({ error: "That listing isn't in this co-op" }, { status: 400 });
    }
    return NextResponse.json(await prisma.expense.update({ where: { id: found.expense.id }, data: parsed.data }));
  } catch (err) {
    console.error("PATCH finance expense error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

export async function DELETE(_req: Request, { params }: Params) {
  try {
    const session = await auth();
    if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const found = await load((await params).id, session.user.id);
    if ("status" in found) return NextResponse.json({ error: found.status === 404 ? "Not found" : "Forbidden" }, { status: found.status });
    await prisma.expense.delete({ where: { id: found.expense.id } });
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("DELETE finance expense error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
