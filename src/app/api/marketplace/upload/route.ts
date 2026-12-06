import { NextResponse } from "next/server";
import { writeFile, mkdir } from "fs/promises";
import path from "path";
import { auth } from "@/lib/auth";
import { requireCoopMember } from "@/lib/coopAuth";

const ALLOWED: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
};
const MAX_BYTES = 8 * 1024 * 1024;

export async function POST(req: Request) {
  const session = await auth();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  try {
    const formData = await req.formData();
    const file = formData.get("file") as File | null;
    const coopId = formData.get("coopId") as string | null;
    if (!file) return NextResponse.json({ error: "No file provided" }, { status: 400 });
    if (!coopId) return NextResponse.json({ error: "coopId required" }, { status: 400 });

    const membership = await requireCoopMember(session.user.id, coopId);
    if (!membership) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

    const ext = ALLOWED[file.type];
    if (!ext) return NextResponse.json({ error: "Only JPEG, PNG, WEBP, or GIF images are allowed" }, { status: 400 });
    if (file.size > MAX_BYTES) return NextResponse.json({ error: "Image must be under 8MB" }, { status: 400 });

    const bytes = await file.arrayBuffer();
    const buffer = Buffer.from(bytes);
    const filename = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;

    // coopId comes from an authenticated member's own id, not user input used as a path —
    // still safe to join directly even so, since it's a cuid with no path separators.
    const uploadsDir = path.join(process.cwd(), "public", "uploads", "marketplace", coopId);
    await mkdir(uploadsDir, { recursive: true });
    await writeFile(path.join(uploadsDir, filename), buffer);

    return NextResponse.json({ url: `/uploads/marketplace/${coopId}/${filename}` });
  } catch (err) {
    console.error("POST /api/marketplace/upload error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
