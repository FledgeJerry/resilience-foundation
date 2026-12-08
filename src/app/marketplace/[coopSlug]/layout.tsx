import type { Metadata } from "next";
import { prisma } from "@/lib/prisma";

// What a shared shop or item link says in Messages, social posts and browser tabs.
export async function generateMetadata({ params }: { params: Promise<{ coopSlug: string }> }): Promise<Metadata> {
  const { coopSlug } = await params;
  const coop = await prisma.coop.findUnique({ where: { slug: coopSlug }, select: { name: true, tagline: true, logoUrl: true } });
  if (!coop) return {};

  const title = `${coop.name} Marketplace`;
  const description = coop.tagline ?? `Shop from ${coop.name}`;
  const images = coop.logoUrl ? [coop.logoUrl] : undefined;
  return {
    ...(coop.logoUrl ? { icons: { icon: coop.logoUrl, apple: coop.logoUrl } } : {}),
    title: { absolute: title },
    description,
    // item pages share this layout: clear the site-wide canonical "/" rather than set one
    alternates: { canonical: null },
    openGraph: { type: "website", siteName: title, title, description, images },
    twitter: { card: "summary", title, description, images },
  };
}

export default function ShopLayout({ children }: { children: React.ReactNode }) {
  return children;
}
