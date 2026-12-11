import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { geocodeStructured } from "@/lib/geocode";
import { slugify } from "@/lib/slugify";

export async function GET(req: Request) {
  try {
    const session = await auth();
    if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const { searchParams } = new URL(req.url);
    const asUserId = searchParams.get("userId");
    if (asUserId && session.user.role !== "ADMIN") {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    const targetUserId = asUserId ?? session.user.id;

    const memberships = await prisma.coopMember.findMany({
      where: { userId: targetUserId },
      include: { coop: { select: { id: true, name: true, createdAt: true, isPublic: true, website: true, contactEmail: true, phone: true, street: true, city: true, state: true, zip: true, slug: true, tagline: true, logoUrl: true, shipFromName: true, shipFromStreet: true, shipFromCity: true, shipFromState: true, shipFromZip: true, shipFromPhone: true } } },
      orderBy: { coop: { createdAt: "asc" } },
    });

    return NextResponse.json(memberships.map((m) => ({ ...m.coop, role: m.role })));
  } catch (err) {
    console.error("GET /api/coops error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

export async function POST(req: Request) {
  const session = await auth();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { name } = await req.json();
  if (!name?.trim()) return NextResponse.json({ error: "name required" }, { status: 400 });

  const coop = await prisma.coop.create({
    data: {
      name: name.trim(),
      members: {
        create: { userId: session.user.id, role: "OWNER" },
      },
    },
  });

  return NextResponse.json({ ...coop, role: "OWNER" });
}

export async function PATCH(req: Request) {
  const session = await auth();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { coopId, isPublic, website, contactEmail, phone, street, city, state, zip, slug, tagline, logoUrl } = await req.json();
  if (!coopId) return NextResponse.json({ error: "coopId required" }, { status: 400 });

  const membership = await prisma.coopMember.findUnique({
    where: { coopId_userId: { coopId, userId: session.user.id } },
  });
  if (!membership || membership.role !== "OWNER") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const addressChanged = street !== undefined || city !== undefined || state !== undefined || zip !== undefined;

  const RESERVED_SLUGS = ["manage", "success", "all", "co-ops", "cart"];
  const cleanSlug = slug !== undefined && slug ? slugify(String(slug)) : slug;
  if (cleanSlug) {
    if (RESERVED_SLUGS.includes(cleanSlug)) {
      return NextResponse.json({ error: "That storefront URL is reserved — please choose another" }, { status: 409 });
    }
    const existing = await prisma.coop.findUnique({ where: { slug: cleanSlug } });
    if (existing && existing.id !== coopId) {
      return NextResponse.json({ error: "That storefront URL is already taken" }, { status: 409 });
    }
  }

  const coop = await prisma.coop.update({
    where: { id: coopId },
    data: {
      ...(isPublic !== undefined && { isPublic }),
      ...(website !== undefined && { website: website?.trim() || null }),
      ...(contactEmail !== undefined && { contactEmail: contactEmail?.trim() || null }),
      ...(phone !== undefined && { phone: phone?.trim() || null }),
      ...(street !== undefined && { street: street?.trim() || null }),
      ...(city !== undefined && { city: city?.trim() || null }),
      ...(state !== undefined && { state: state?.trim() || null }),
      ...(zip !== undefined && { zip: zip?.trim() || null }),
      ...(slug !== undefined && { slug: cleanSlug || null }),
      ...(tagline !== undefined && { tagline: tagline?.trim() || null }),
      ...(logoUrl !== undefined && { logoUrl: logoUrl?.trim() || null }),
    },
  });

  if (addressChanged) {
    const coords = await geocodeStructured(coop.street, coop.city, coop.state, coop.zip);
    await prisma.coop.update({ where: { id: coopId }, data: { ...coords, geocodeTriedAt: coords ? new Date() : null } });
  }

  return NextResponse.json(coop);
}
