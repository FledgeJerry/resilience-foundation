import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { requireCoopMember } from "@/lib/coopAuth";
import { buildReport, periodFrom } from "@/lib/finance";

type Params = { params: Promise<{ coopId: string }> };

export async function GET(req: Request, { params }: Params) {
  try {
    const session = await auth();
    if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const { coopId } = await params;
    if (!(await requireCoopMember(session.user.id, coopId))) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

    const { from, to, label } = periodFrom(new URL(req.url).searchParams);
    return NextResponse.json({ period: label, ...(await buildReport(coopId, from, to)) });
  } catch (err) {
    console.error("GET finance report error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
