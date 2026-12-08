type SplitRuleLike = { label: string; recipientUserId: string | null; payeeId: string | null; isWorker: boolean; unitType: "PERCENT" | "FIXED_CENTS"; value: number };

// Computes each split rule's share of a sale's net proceeds (priceCents * quantity).
// FIXED_CENTS scales with quantity (each unit sold contributes another fixed share);
// PERCENT (basis points) is a share of the total line amount.
export function computeSplitAllocations(splitRules: SplitRuleLike[], unitPriceCents: number, quantity: number) {
  const netCents = unitPriceCents * quantity;
  return splitRules.map((rule) => ({
    label: rule.label,
    recipientUserId: rule.recipientUserId,
    payeeId: rule.payeeId,
    isWorker: rule.isWorker,
    workerUnits: rule.isWorker ? quantity : null,
    amountCents:
      rule.unitType === "FIXED_CENTS" ? rule.value * quantity : Math.round((rule.value / 10000) * netCents),
  }));
}
