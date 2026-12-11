import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { requireCoopOwner } from "@/lib/coopAuth";

type Params = { params: Promise<{ coopId: string }> };

// The return address printed on shipping labels.
export async function PATCH(req: Request, { params }: Params) {
  try {
    const session = await auth();
    if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const { coopId } = await params;
    if (!(await requireCoopOwner(session.user.id, coopId))) return NextResponse.json({ error: "Only the co-op owner can change this" }, { status: 403 });

    const b = await req.json();
    const text = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);
    const state = text(b.state)?.toUpperCase() ?? null;
    const zip = text(b.zip);
    if (state && !/^[A-Z]{2}$/.test(state)) return NextResponse.json({ error: "Use the 2-letter state, like MI" }, { status: 400 });
    if (zip && !/^\d{5}(-\d{4})?$/.test(zip)) return NextResponse.json({ error: "Enter a 5-digit zip code" }, { status: 400 });

    const coop = await prisma.coop.update({
      where: { id: coopId },
      data: { shipFromName: text(b.name), shipFromStreet: text(b.street), shipFromCity: text(b.city), shipFromState: state, shipFromZip: zip, shipFromPhone: text(b.phone) },
      select: { shipFromName: true, shipFromStreet: true, shipFromCity: true, shipFromState: true, shipFromZip: true, shipFromPhone: true },
    });
    return NextResponse.json(coop);
  } catch (err) {
    console.error("PATCH /api/coops/[coopId]/ship-from error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
