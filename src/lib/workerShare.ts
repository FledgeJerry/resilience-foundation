import { prisma } from "@/lib/prisma";
import { computeSplitAllocations } from "@/lib/marketplaceSplits";

export type WorkerChoice = { payeeId: string; quantity: number };

// Records who made the units on an order by dividing its worker share between
// them. Units nobody is named for stay as an unnamed share. An order from before
// the item had a worker share gets one from the item's current split.
// Returns an error message, or null on success.
export async function assignWorkers(orderId: string, choices: WorkerChoice[], isOwner: boolean): Promise<string | null> {
  const order = await prisma.order.findUnique({
    where: { id: orderId },
    include: { allocations: true, listing: { include: { splitRules: true } } },
  });
  if (!order) return "Order not found";
  if (order.status !== "PAID" && order.status !== "FULFILLED") return `A ${order.status.toLowerCase()} order can't have a worker`;

  if (choices.some((c) => !Number.isInteger(c.quantity) || c.quantity < 1)) return "Each worker needs a quantity of at least 1";
  const named = choices.reduce((sum, c) => sum + c.quantity, 0);
  if (named > order.quantity) return `This order only has ${order.quantity}`;
  const ids = [...new Set(choices.map((c) => c.payeeId))];
  if ((await prisma.payee.count({ where: { id: { in: ids }, coopId: order.coopId } })) !== ids.length) return "Choose a worker from the payee list";

  const current = order.allocations.filter((a) => a.isWorker);
  const paid = current.filter((a) => a.paidOut);
  if (paid.length && paid.length < current.length) return "Part of this worker share is marked paid. Make it all paid or all unpaid first.";
  if (paid.some((a) => a.payeeId) && !isOwner) return "This worker has been marked paid. Only the co-op owner can change it.";

  let totalCents = current.reduce((sum, a) => sum + a.amountCents, 0);
  let label = current[0]?.label;
  if (!current.length) {
    const rule = order.listing.splitRules.find((r) => r.isWorker);
    if (!rule) return "Add a Worker share to this item's split first (Listings tab, Edit split)";
    totalCents = computeSplitAllocations([rule], order.unitPriceCents, order.quantity)[0].amountCents;
    label = rule.label;
    const others = order.allocations.reduce((sum, a) => sum + a.amountCents, 0);
    if (others + totalCents > order.amountTotalCents) {
      return "This order's existing splits already use too much of the sale to add a worker share";
    }
  }

  // Whole cents per unit, with any leftover cents going to the first units.
  const centsFor = (from: number, count: number) => {
    const upTo = (n: number) => n * Math.floor(totalCents / order.quantity) + Math.min(n, totalCents % order.quantity);
    return upTo(from + count) - upTo(from);
  };
  const shares: { payeeId: string | null; units: number }[] = choices.map((c) => ({ payeeId: c.payeeId, units: c.quantity }));
  if (named < order.quantity) shares.push({ payeeId: null, units: order.quantity - named });
  if (paid.length && shares.some((s) => !s.payeeId)) return "This share is marked paid, so every unit needs a worker";

  let from = 0;
  const rows = shares.map((share) => {
    const amountCents = centsFor(from, share.units);
    from += share.units;
    return {
      orderId,
      label: label!,
      isWorker: true,
      payeeId: share.payeeId,
      workerUnits: share.units,
      amountCents,
      paidOut: paid.length > 0,
      paidOutAt: paid[0]?.paidOutAt ?? null,
    };
  });

  await prisma.$transaction([
    prisma.orderSplitAllocation.deleteMany({ where: { orderId, isWorker: true } }),
    prisma.orderSplitAllocation.createMany({ data: rows }),
  ]);
  return null;
}
