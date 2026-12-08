"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { useCarts } from "@/lib/cart";

export type Shop = { slug: string; name: string | null; tagline: string | null };

// Marketplace pages that don't belong to any single co-op.
const NOT_SHOPS = ["manage", "co-ops"];

// Which co-op's shop the visitor is in, if any.
export function useShopSlug(): string | null {
  const pathname = usePathname();
  const cartSlugs = Object.keys(useCarts());
  const [paidSlug, setPaidSlug] = useState<string | null>(null);

  useEffect(() => {
    setPaidSlug(pathname === "/marketplace/success" ? new URLSearchParams(window.location.search).get("coop") : null);
  }, [pathname]);

  const [, section, page] = pathname.split("/");
  let slug: string | null = null;
  if (section === "marketplace" && page && !NOT_SHOPS.includes(page)) {
    // A cart spanning several co-ops stays under the platform name.
    if (page === "cart") slug = cartSlugs.length === 1 ? cartSlugs[0] : null;
    else if (page === "success") slug = paidSlug;
    else slug = page;
  }
  return slug;
}

// The shop's name and tagline, so the header can carry them instead of ours.
// The name is null while it loads.
export function useShop(): Shop | null {
  const slug = useShopSlug();
  const [loaded, setLoaded] = useState<Shop | null>(null);

  useEffect(() => {
    if (!slug) return;
    let current = true;
    fetch(`/api/public/marketplace/coops/${encodeURIComponent(slug)}`).then(async (r) => {
      if (!r.ok || !current) return;
      const coop = await r.json();
      setLoaded({ slug, name: coop.name, tagline: coop.tagline });
    });
    return () => { current = false; };
  }, [slug]);

  if (!slug) return null;
  return loaded?.slug === slug ? loaded : { slug, name: null, tagline: null };
}
