"use client";

import { useSyncExternalStore } from "react";
import { MAX_CART_LINES, MAX_LINE_QTY, MAX_NOTE_CHARS } from "@/lib/cartLimits";

// The cart lives in the buyer's browser. It stores only what they chose; titles
// and prices are always re-read from the server.
export type CartLine = { listingId: string; quantity: number; note: string };
export type Carts = Record<string, CartLine[]>; // keyed by co-op slug

const KEY = "marketplace-carts";
const CHANGED = "marketplace-carts-changed";
const EMPTY: Carts = {};

let cachedRaw: string | null = null;
let cached: Carts = EMPTY;

function read(): Carts {
  const raw = localStorage.getItem(KEY);
  if (raw !== cachedRaw) {
    cachedRaw = raw;
    try { cached = raw ? JSON.parse(raw) : EMPTY; } catch { cached = EMPTY; }
  }
  return cached;
}

function subscribe(onChange: () => void) {
  window.addEventListener(CHANGED, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(CHANGED, onChange);
    window.removeEventListener("storage", onChange);
  };
}

export function useCarts(): Carts {
  return useSyncExternalStore(subscribe, read, () => EMPTY);
}

export function setCart(coopSlug: string, lines: CartLine[]) {
  const next = { ...read() };
  if (lines.length) next[coopSlug] = lines;
  else delete next[coopSlug];
  localStorage.setItem(KEY, JSON.stringify(next));
  window.dispatchEvent(new Event(CHANGED));
}

// Same item with the same note merges; a different note (e.g. another size) gets
// its own line. Returns false when the cart is full.
export function addToCart(coopSlug: string, line: CartLine): boolean {
  const lines = [...(read()[coopSlug] ?? [])];
  const note = line.note.trim().slice(0, MAX_NOTE_CHARS);
  const i = lines.findIndex((l) => l.listingId === line.listingId && l.note.trim() === note);
  if (i >= 0) {
    lines[i] = { ...lines[i], quantity: Math.min(MAX_LINE_QTY, lines[i].quantity + line.quantity) };
  } else {
    if (lines.length >= MAX_CART_LINES) return false;
    lines.push({ listingId: line.listingId, quantity: Math.min(MAX_LINE_QTY, line.quantity), note });
  }
  setCart(coopSlug, lines);
  return true;
}
