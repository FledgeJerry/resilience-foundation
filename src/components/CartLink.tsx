"use client";

import Link from "next/link";
import { useCarts } from "@/lib/cart";

export default function CartLink() {
  const carts = useCarts();
  const count = Object.values(carts).flat().reduce((sum, l) => sum + l.quantity, 0);
  return (
    <div style={{ display: "flex", justifyContent: "flex-end", marginBottom: "1rem" }}>
      <Link href="/marketplace/cart" className="btn btn--ghost btn--sm">🛒 Cart ({count})</Link>
    </div>
  );
}
