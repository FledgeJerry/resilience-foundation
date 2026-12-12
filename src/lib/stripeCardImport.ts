import { prisma } from "@/lib/prisma";
import { stripe } from "@/lib/stripe";

export const NEEDS_CATEGORY = "Needs category";
// Money moved into the EasyPost wallet. The label postage is already counted from
// each label bought, so top-ups are shown for reference but left out of costs.
export const TOPUP_CATEGORY = "Postage wallet top-up";
export const EXCLUDED_CATEGORIES = [TOPUP_CATEGORY];

// Merchant category codes worth guessing; anything else lands in "Needs category".
const MCC: Record<string, string> = {
  "4214": "Shipping and postage", "4215": "Shipping and postage", "9402": "Shipping and postage",
  "5734": "Software and fees", "7372": "Software and fees", "7379": "Software and fees", "5817": "Software and fees", "5818": "Software and fees",
  "7311": "Marketing", "7333": "Marketing", "7338": "Marketing",
  "8931": "Professional services", "8999": "Professional services", "7392": "Professional services",
};

function categoryFor(merchant: string, mcc: string | null) {
  if (/easypost/i.test(merchant)) return TOPUP_CATEGORY;
  return (mcc && MCC[mcc]) || NEEDS_CATEGORY;
}

// Copies the Stripe card's purchases into a co-op's expense list. Rows already
// imported are skipped, so edits made to them afterward are never overwritten.
export async function importStripeCardPurchases(coopId: string, userId: string, since: Date) {
  const rows: {
    coopId: string; date: Date; amountCents: number; category: string; vendor: string | null;
    description: string | null; source: "STRIPE"; externalId: string; createdById: string;
  }[] = [];

  for await (const t of stripe.issuing.transactions.list({ created: { gte: Math.floor(since.getTime() / 1000) }, limit: 100 })) {
    if (t.currency !== "usd") continue;
    const merchant = t.merchant_data?.name?.trim() || "Unknown merchant";
    rows.push({
      coopId,
      date: new Date(t.created * 1000),
      // Stripe reports purchases as negative amounts and refunds as positive; an expense is the reverse.
      amountCents: -t.amount,
      category: categoryFor(merchant, t.merchant_data?.category_code ?? null),
      vendor: merchant.slice(0, 120),
      description: [t.merchant_data?.city, t.type === "refund" ? "refund" : null].filter(Boolean).join(", ") || null,
      source: "STRIPE",
      externalId: t.id,
      createdById: userId,
    });
    if (rows.length >= 2000) break;
  }

  const result = await prisma.expense.createMany({ data: rows, skipDuplicates: true });
  return { found: rows.length, added: result.count, skipped: rows.length - result.count };
}
