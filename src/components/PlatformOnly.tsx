"use client";

import { useShopSlug } from "@/components/useShop";

// Hides platform branding while a visitor is inside a co-op's shop.
export default function PlatformOnly({ children }: { children: React.ReactNode }) {
  return useShopSlug() ? null : children;
}
