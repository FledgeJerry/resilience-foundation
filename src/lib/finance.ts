import { prisma } from "@/lib/prisma";
import { EXCLUDED_CATEGORIES } from "@/lib/stripeCardImport";

export const EXPENSE_CATEGORIES = ["Materials", "Supplies", "Equipment", "Shipping and postage", "Software and fees", "Space and utilities", "Marketing", "Professional services", "Other", "Needs category", "Postage wallet top-up"];
export const TIME_ACTIVITIES = ["Making", "Shipping and fulfillment", "Selling", "Admin and bookkeeping", "Meetings", "Learning and training", "Other"];
export const PLANET_TAGS = ["LOCAL", "RECYCLED", "NEW", "SHIPPED_FAR"] as const;

// "2026-12-01" style dates only; anything else is rejected.
export function parseDay(value: unknown): Date | null {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const d = new Date(`${value}T12:00:00.000Z`);
  return Number.isNaN(d.getTime()) ? null : d;
}

// Optional ?from=&to= (inclusive days). Defaults to the whole calendar year.
export function periodFrom(searchParams: URLSearchParams) {
  const now = new Date();
  const from = parseDay(searchParams.get("from")) ?? new Date(Date.UTC(now.getUTCFullYear(), 0, 1));
  const toDay = parseDay(searchParams.get("to")) ?? new Date(Date.UTC(now.getUTCFullYear(), 11, 31));
  const to = new Date(toDay.getTime() + 24 * 3600 * 1000); // exclusive upper bound
  return { from, to, label: { from: from.toISOString().slice(0, 10), to: toDay.toISOString().slice(0, 10) } };
}

export type Report = Awaited<ReturnType<typeof buildReport>>;

// Everything the Finances report shows for one co-op over one period.
export async function buildReport(coopId: string, from: Date, to: Date) {
  const live = { notIn: ["REFUNDED", "CANCELLED", "PENDING"] as ("REFUNDED" | "CANCELLED" | "PENDING")[] };
  const [orders, expenses, allocations, time, memberCount, holders] = await Promise.all([
    prisma.order.findMany({
      where: { coopId, status: live, createdAt: { gte: from, lt: to } },
      select: { amountTotalCents: true, shippingCents: true, applicationFeeCents: true, channel: true },
    }),
    prisma.expense.findMany({ where: { coopId, date: { gte: from, lt: to } } }),
    prisma.orderSplitAllocation.findMany({
      where: { order: { coopId, status: live, createdAt: { gte: from, lt: to } } },
      select: { amountCents: true, paidOut: true, isWorker: true, label: true, payee: { select: { name: true, holderUserId: true } } },
    }),
    prisma.timeEntry.findMany({ where: { coopId, date: { gte: from, lt: to } }, include: { user: { select: { id: true, name: true, email: true } } } }),
    prisma.coopMember.count({ where: { coopId } }),
    prisma.payee.count({ where: { coopId, holderUserId: { not: null } } }),
  ]);

  // Postage is bought once per box but stored on every line, so count each shipment once.
  const labels = await prisma.order.findMany({
    where: { coopId, labelBoughtAt: { gte: from, lt: to }, labelCostCents: { not: null }, easypostShipmentId: { not: null } },
    select: { easypostShipmentId: true, labelCostCents: true },
  });
  const postage = new Map<string, number>();
  for (const l of labels) postage.set(l.easypostShipmentId!, l.labelCostCents!);
  const postageCents = [...postage.values()].reduce((a, b) => a + b, 0);

  const sum = <T,>(rows: T[], f: (r: T) => number) => rows.reduce((a, r) => a + f(r), 0);
  const itemSales = sum(orders, (o) => o.amountTotalCents);
  const shippingCollected = sum(orders, (o) => o.shippingCents);
  const cardFees = sum(orders, (o) => o.applicationFeeCents);
  const onlineSales = sum(orders.filter((o) => o.channel === "STRIPE"), (o) => o.amountTotalCents);

  // Postage wallet top-ups are memo only: the label postage is already counted above.
  const counted = expenses.filter((e) => !EXCLUDED_CATEGORIES.includes(e.category));
  const topUpCents = sum(expenses.filter((e) => EXCLUDED_CATEGORIES.includes(e.category)), (e) => e.amountCents);
  const byCategory = new Map<string, number>();
  for (const e of counted) byCategory.set(e.category, (byCategory.get(e.category) ?? 0) + e.amountCents);
  const expenseCents = sum(counted, (e) => e.amountCents);
  const needsCategoryCents = byCategory.get("Needs category") ?? 0;

  const revenue = itemSales + shippingCollected;
  const operatingCosts = cardFees + postageCents + expenseCents;

  // Splits: money earmarked for people and purposes out of item sales.
  const payeeTotals = new Map<string, { name: string; member: boolean; owed: number; paid: number }>();
  for (const a of allocations) {
    const name = a.payee?.name ?? (a.isWorker ? "Worker (not named yet)" : a.label.trim() || "(no label)");
    const row = payeeTotals.get(name) ?? { name, member: !!a.payee?.holderUserId, owed: 0, paid: 0 };
    if (a.paidOut) row.paid += a.amountCents;
    else row.owed += a.amountCents;
    payeeTotals.set(name, row);
  }
  const SUPPLIES_SPEND = ["Materials", "Supplies"];
  const shares = [...payeeTotals.values()].sort((a, b) => b.owed + b.paid - (a.owed + a.paid));
  const splitTotal = sum(shares, (s) => s.owed + s.paid);
  const memberShare = sum(shares.filter((s) => s.member), (s) => s.owed + s.paid);

  // People
  const hours = sum(time, (t) => t.hours);
  const byMember = new Map<string, { name: string; hours: number }>();
  const byActivity = new Map<string, number>();
  for (const t of time) {
    const m = byMember.get(t.userId) ?? { name: t.user.name || "A member", hours: 0 };
    m.hours += t.hours;
    byMember.set(t.userId, m);
    byActivity.set(t.activity, (byActivity.get(t.activity) ?? 0) + t.hours);
  }

  // Planet
  const byTag = new Map<string, number>();
  const quantities = new Map<string, number>();
  for (const e of expenses) {
    byTag.set(e.planetTag ?? "UNTAGGED", (byTag.get(e.planetTag ?? "UNTAGGED") ?? 0) + e.amountCents);
    if (e.planetQty && e.planetUnit) quantities.set(e.planetUnit.trim().toLowerCase(), (quantities.get(e.planetUnit.trim().toLowerCase()) ?? 0) + e.planetQty);
  }
  const tagged = expenseCents - (byTag.get("UNTAGGED") ?? 0);
  const goodCents = (byTag.get("LOCAL") ?? 0) + (byTag.get("RECYCLED") ?? 0);

  return {
    profit: {
      itemSales, shippingCollected, revenue, onlineSales, inPersonSales: itemSales - onlineSales,
      cardFees, postageCents, expenseCents, topUpCents, needsCategoryCents, expensesByCategory: [...byCategory.entries()].map(([category, cents]) => ({ category, cents })).sort((a, b) => b.cents - a.cents),
      operatingCosts, netBeforeShares: revenue - operatingCosts,
      shares, splitTotal, afterShares: revenue - operatingCosts - splitTotal,
      // money set aside for supplies in the splits vs. what was actually spent on them
      supplies: (() => {
        const setAside = sum(shares.filter((s) => s.name.trim().toLowerCase() === "supplies"), (s) => s.owed + s.paid);
        const spent = sum(counted.filter((e) => SUPPLIES_SPEND.includes(e.category)), (e) => e.amountCents);
        return { setAsideCents: setAside, spentCents: spent, differenceCents: setAside - spent };
      })(),
    },
    people: {
      hours, entries: time.length,
      byMember: [...byMember.values()].sort((a, b) => b.hours - a.hours),
      byActivity: [...byActivity.entries()].map(([activity, h]) => ({ activity, hours: h })).sort((a, b) => b.hours - a.hours),
      memberShareCents: memberShare,
      // an estimate: what the splits give members, spread over the hours they logged
      effectiveHourlyCents: hours > 0 ? Math.round(memberShare / hours) : null,
    },
    planet: {
      byTag: [...byTag.entries()].map(([tag, cents]) => ({ tag, cents })),
      taggedCents: tagged, localOrRecycledCents: goodCents,
      localOrRecycledPct: tagged > 0 ? Math.round((goodCents / tagged) * 100) : null,
      quantities: [...quantities.entries()].map(([unit, qty]) => ({ unit, qty })),
    },
    ownership: {
      members: memberCount, payeesWithAccountHolders: holders,
      memberSharePctOfSales: itemSales > 0 ? Math.round((memberShare / itemSales) * 100) : null,
    },
  };
}
