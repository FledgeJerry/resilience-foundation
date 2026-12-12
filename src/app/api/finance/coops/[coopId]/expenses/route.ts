import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { requireCoopMember } from "@/lib/coopAuth";
import { periodFrom } from "@/lib/finance";
import { readExpense } from "@/lib/expenseInput";

type Params = { params: Promise<{ coopId: string }> };

export async function GET(req: Request, { params }: Params) {
  try {
    const session = await auth();
    if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const { coopId } = await params;
    // Anyone signed in can read a co-op's books; receipts and who-entered-it stay with members.
    const isMember = !!(await requireCoopMember(session.user.id, coopId));

    const { from, to } = periodFrom(new URL(req.url).searchParams);
    const expenses = await prisma.expense.findMany({
      where: { coopId, date: { gte: from, lt: to } },
      include: { listing: { select: { title: true } }, createdBy: { select: { name: true, email: true } } },
      orderBy: [{ date: "desc" }, { createdAt: "desc" }],
      take: 1000,
    });
    return NextResponse.json(isMember ? expenses : expenses.map((e) => ({ ...e, receiptUrl: null, createdBy: null, createdById: null })));
  } catch (err) {
    console.error("GET finance expenses error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

export async function POST(req: Request, { params }: Params) {
  try {
    const session = await auth();
    if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const { coopId } = await params;
    if (!(await requireCoopMember(session.user.id, coopId))) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

    const parsed = readExpense(await req.json());
    if ("error" in parsed) return NextResponse.json({ error: parsed.error }, { status: 400 });
    if (parsed.data.listingId) {
      const listing = await prisma.listing.findFirst({ where: { id: parsed.data.listingId, coopId } });
      if (!listing) return NextResponse.json({ error: "That listing isn't in this co-op" }, { status: 400 });
    }
    const expense = await prisma.expense.create({ data: { ...parsed.data, coopId, createdById: session.user.id } });
    return NextResponse.json(expense);
  } catch (err) {
    console.error("POST finance expenses error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
