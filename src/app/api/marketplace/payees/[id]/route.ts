import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { requireCoopOwner } from "@/lib/coopAuth";
import { checkPayee, payeeInclude } from "@/lib/payees";

type Params = { params: Promise<{ id: string }> };

async function ownedPayee(id: string) {
  const session = await auth();
  if (!session) return { error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  const payee = await prisma.payee.findUnique({ where: { id } });
  if (!payee) return { error: NextResponse.json({ error: "Not found" }, { status: 404 }) };
  if (!(await requireCoopOwner(session.user.id, payee.coopId))) {
    return { error: NextResponse.json({ error: "Only the co-op owner can manage payees" }, { status: 403 }) };
  }
  return { payee };
}

export async function PATCH(req: Request, { params }: Params) {
  try {
    const { payee, error } = await ownedPayee((await params).id);
    if (error) return error;

    const body = await req.json();
    const name = body.name === undefined ? payee.name : String(body.name).trim();
    const holderUserId = body.holderUserId === undefined ? payee.holderUserId : body.holderUserId || null;
    // Only re-check the holder when it changes, so a payee can still be renamed
    // after its holder has left the co-op.
    const problem = await checkPayee(payee.coopId, name, holderUserId === payee.holderUserId ? null : holderUserId, payee.id);
    if (problem) return NextResponse.json({ error: problem }, { status: 400 });

    const updated = await prisma.payee.update({ where: { id: payee.id }, data: { name, holderUserId }, include: payeeInclude });
    return NextResponse.json(updated);
  } catch (err) {
    console.error("PATCH /api/marketplace/payees/[id] error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

export async function DELETE(_req: Request, { params }: Params) {
  try {
    const { payee, error } = await ownedPayee((await params).id);
    if (error) return error;

    const used =
      (await prisma.splitRule.count({ where: { payeeId: payee.id } })) +
      (await prisma.orderSplitAllocation.count({ where: { payeeId: payee.id } }));
    if (used) return NextResponse.json({ error: `${payee.name} is used in splits or the ledger, so it can't be removed` }, { status: 400 });

    await prisma.payee.delete({ where: { id: payee.id } });
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("DELETE /api/marketplace/payees/[id] error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
