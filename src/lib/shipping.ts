import { prisma } from "@/lib/prisma";

// One padded mailer for everything until listings get their own sizes.
export const PARCEL_INCHES = { length: 10, width: 8, height: 2 };
// The mailer itself, added to the items' weight.
export const PACKAGING_OZ = 1;

export type ParsedAddress = { name: string; street1: string; street2?: string; city: string; state: string; zip: string; country: string };

// Orders store the buyer's address as text built by the Stripe webhook:
// name, line 1, optional line 2, "City, ST 12345", country (one per line).
export function parseAddress(text: string, fallbackName: string): ParsedAddress | null {
  const lines = text.split("\n").map((l) => l.trim()).filter(Boolean);
  if (lines.length < 4) return null;
  const country = lines[lines.length - 1];
  const cityLine = lines[lines.length - 2];
  const match = cityLine.match(/^(.*?),?\s+([A-Za-z]{2})\s+(\d{5}(?:-\d{4})?)$/);
  if (!match) return null;
  const street = lines.slice(1, -2);
  if (!street.length) return null;
  return {
    name: lines[0] || fallbackName,
    street1: street[0],
    street2: street[1],
    city: match[1],
    state: match[2].toUpperCase(),
    zip: match[3],
    country: country.length === 2 ? country.toUpperCase() : "US",
  };
}

// Every line of one cart checkout ships in one box.
export async function shipmentGroup(orderId: string) {
  const order = await prisma.order.findUnique({ where: { id: orderId }, include: { listing: true } });
  if (!order) return null;
  const coop = await prisma.coop.findUnique({ where: { id: order.coopId } });
  if (!coop) return null;
  const rows = order.stripeSessionId
    ? await prisma.order.findMany({ where: { stripeSessionId: order.stripeSessionId, coopId: order.coopId }, include: { listing: true }, orderBy: { lineIndex: "asc" } })
    : [order];
  return { order, rows, coop };
}

export function groupWeightOz(rows: { quantity: number; listing: { type: string; weightOz: number | null; title: string } }[]) {
  let total = 0;
  for (const r of rows) {
    if (r.listing.type !== "PHYSICAL") continue;
    if (!r.listing.weightOz || r.listing.weightOz <= 0) return { error: `Set a weight on “${r.listing.title}” first (edit the listing)` };
    total += r.listing.weightOz * r.quantity;
  }
  if (total <= 0) return { error: "Nothing in this order is a physical item to ship" };
  return { weightOz: Math.round((total + PACKAGING_OZ) * 10) / 10 };
}
