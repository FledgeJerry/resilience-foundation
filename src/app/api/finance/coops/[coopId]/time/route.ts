import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { requireCoopMember } from "@/lib/coopAuth";
import { periodFrom } from "@/lib/finance";
import { readTime } from "@/lib/timeInput";

type Params = { params: Promise<{ coopId: string }> };

export async function GET(req: Request, { params }: Params) {
  try {
    const session = await auth();
    if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const { coopId } = await params;
    // Anyone signed in can read the hours; email addresses stay with members.
    const isMember = !!(await requireCoopMember(session.user.id, coopId));

    const { from, to } = periodFrom(new URL(req.url).searchParams);
    const entries = await prisma.timeEntry.findMany({
      where: { coopId, date: { gte: from, lt: to } },
      include: { user: { select: { id: true, name: true, email: true } } },
      orderBy: [{ date: "desc" }, { createdAt: "desc" }],
      take: 1000,
    });
    return NextResponse.json(isMember ? entries : entries.map((e) => ({ ...e, user: { id: e.user.id, name: e.user.name || "A member", email: "" } })));
  } catch (err) {
    console.error("GET finance time error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

// Members log their own hours. An owner can log hours for another member.
export async function POST(req: Request, { params }: Params) {
  try {
    const session = await auth();
    if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const { coopId } = await params;
    const membership = await requireCoopMember(session.user.id, coopId);
    if (!membership) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

    const body = await req.json();
    const parsed = readTime(body);
    if ("error" in parsed) return NextResponse.json({ error: parsed.error }, { status: 400 });

    let userId = session.user.id;
    if (typeof body.userId === "string" && body.userId && body.userId !== userId) {
      if (membership.role !== "OWNER") return NextResponse.json({ error: "Only the co-op owner can log hours for someone else" }, { status: 403 });
      if (!(await requireCoopMember(body.userId, coopId))) return NextResponse.json({ error: "That person isn't a member of this co-op" }, { status: 400 });
      userId = body.userId;
    }
    return NextResponse.json(await prisma.timeEntry.create({ data: { ...parsed.data, coopId, userId } }));
  } catch (err) {
    console.error("POST finance time error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
