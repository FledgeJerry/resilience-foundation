import type { Metadata } from "next";

// A cart lives in each visitor's own browser, so its link preview names no co-op.
export const metadata: Metadata = {
  title: { absolute: "Your Marketplace Cart" },
  description: "Review your items and check out.",
  alternates: { canonical: null },
  openGraph: { type: "website", title: "Your Marketplace Cart", description: "Review your items and check out." },
};

export default function CartLayout({ children }: { children: React.ReactNode }) {
  return children;
}
