import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { requireCoopMember } from "@/lib/coopAuth";
import { assignWorkers } from "@/lib/workerShare";

type Params = { params: Promise<{ id: string }> };

// Body: { workers: [{ payeeId, quantity }] }
export async function PUT(req: Request, { params }: Params) {
  try {
    const session = await auth();
    if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const { id } = await params;
    const order = await prisma.order.findUnique({ where: { id } });
    if (!order) return NextResponse.json({ error: "Not found" }, { status: 404 });

    const membership = await requireCoopMember(session.user.id, order.coopId);
    if (!membership) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

    const { workers } = await req.json();
    if (!Array.isArray(workers)) return NextResponse.json({ error: "workers must be a list" }, { status: 400 });

    const problem = await assignWorkers(
      id,
      workers.map((w) => ({ payeeId: String(w?.payeeId ?? ""), quantity: Number(w?.quantity) })),
      membership.role === "OWNER",
    );
    if (problem) return NextResponse.json({ error: problem }, { status: 400 });
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("PUT /api/marketplace/orders/[id]/workers error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
