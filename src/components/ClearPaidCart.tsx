"use client";

import { useEffect } from "react";
import { setCart } from "@/lib/cart";

// Empties the paid co-op's cart once Stripe sends the buyer back.
export default function ClearPaidCart() {
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const coop = params.get("coop");
    if (coop && params.get("session_id")) setCart(coop, []);
  }, []);
  return null;
}
