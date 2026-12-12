import { PLANET_TAGS, parseDay } from "@/lib/finance";

type Tag = (typeof PLANET_TAGS)[number];

// Validates an expense form body. Returns clean data for Prisma, or an error message.
export function readExpense(b: Record<string, unknown>) {
  const date = parseDay(b.date);
  if (!date) return { error: "Enter a valid date" } as const;
  const amountCents = Number(b.amountCents);
  if (!Number.isInteger(amountCents) || amountCents <= 0) return { error: "Enter an amount greater than zero" } as const;
  const category = typeof b.category === "string" ? b.category.trim() : "";
  if (!category) return { error: "Choose a category" } as const;
  const text = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim().slice(0, 500) : null);
  const tag = typeof b.planetTag === "string" && (PLANET_TAGS as readonly string[]).includes(b.planetTag) ? (b.planetTag as Tag) : null;
  const qty = b.planetQty === null || b.planetQty === undefined || b.planetQty === "" ? null : Number(b.planetQty);
  if (qty !== null && (!Number.isFinite(qty) || qty < 0)) return { error: "Quantity must be a number" } as const;
  const unit = text(b.planetUnit);
  if (qty !== null && !unit) return { error: "Say what the quantity is measured in (lb, miles, items)" } as const;

  return {
    data: {
      date, amountCents, category: category.slice(0, 80), vendor: text(b.vendor), description: text(b.description),
      receiptUrl: text(b.receiptUrl), listingId: text(b.listingId), planetTag: tag, planetQty: qty, planetUnit: qty !== null ? unit : null,
    },
  } as const;
}
