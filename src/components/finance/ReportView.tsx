"use client";

import { useEffect, useState } from "react";
import { dollars, type Period } from "./FinancesPanel";
import type { Report } from "@/lib/finance";

type Data = Report & { period: { from: string; to: string } };

const TAG_LABEL: Record<string, string> = { LOCAL: "Local", RECYCLED: "Recycled / secondhand", NEW: "New", SHIPPED_FAR: "Shipped from far", UNTAGGED: "Not tagged" };
const hint = { fontSize: "0.8rem", color: "var(--color-text-muted)" } as const;
const num = { fontVariantNumeric: "tabular-nums", textAlign: "right" } as const;

function Line({ label, cents, bold, note }: { label: string; cents: number; bold?: boolean; note?: string }) {
  return (
    <tr style={bold ? { fontWeight: 700, borderTop: "1px solid var(--color-border)" } : undefined}>
      <td>{label}{note && <span style={hint}> {note}</span>}</td>
      <td style={num}>{dollars(cents)}</td>
    </tr>
  );
}

export default function ReportView({ coopId, period, version }: { coopId: string; period: Period; version: number }) {
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let live = true;
    setError("");
    fetch(`/api/finance/coops/${coopId}/report?from=${period.from}&to=${period.to}`)
      .then(async (r) => {
        const d = await r.json().catch(() => null);
        if (!live) return;
        if (!r.ok) return setError(d?.error || "Could not load the report");
        setData(d);
      })
      .catch(() => live && setError("Could not load the report"));
    return () => { live = false; };
  }, [coopId, period.from, period.to, version]);

  if (error) return <div className="alert alert--error">{error}</div>;
  if (!data) return <p style={{ color: "var(--color-text-muted)" }}>Loading…</p>;
  const { profit: p, people, planet, ownership } = data;

  return (
    <div style={{ display: "grid", gap: "1.5rem" }}>
      <div className="card">
        <p style={{ fontWeight: 600, marginBottom: "0.25rem" }}>Profit and loss</p>
        <p style={{ ...hint, marginBottom: "1rem" }}>
          {data.period.from} to {data.period.to}. Counts paid and fulfilled orders on the day they were placed. Refunded and cancelled orders are left out.
        </p>
        <table className="ll-table" style={{ width: "100%" }}>
          <tbody>
            <Line label="Item sales" cents={p.itemSales} note={`(${dollars(p.onlineSales)} online, ${dollars(p.inPersonSales)} in person)`} />
            <Line label="Shipping collected" cents={p.shippingCollected} />
            <Line label="Total revenue" cents={p.revenue} bold />
            <Line label="Card processing fees" cents={-p.cardFees} />
            <Line label="Postage bought" cents={-p.postageCents} />
            {p.expensesByCategory.map((e) => <Line key={e.category} label={e.category} cents={-e.cents} />)}
            <Line label="Total costs" cents={-p.operatingCosts} bold />
            <Line label="Left after costs" cents={p.netBeforeShares} bold />
          </tbody>
        </table>

        {p.needsCategoryCents > 0 && <p style={{ ...hint, marginTop: "0.75rem", color: "var(--color-dome-gold)" }}>⚠ {dollars(p.needsCategoryCents)} of costs are still “Needs category”. Sort them on the Expenses tab.</p>}
        {p.topUpCents > 0 && <p style={{ ...hint, marginTop: "0.5rem" }}>Not counted above: {dollars(p.topUpCents)} put into the postage wallet. Postage is counted from the labels you bought.</p>}

        <p style={{ fontWeight: 600, margin: "1.25rem 0 0.25rem" }}>Supplies: set aside vs. spent</p>
        <p style={{ ...hint, marginBottom: "0.5rem" }}>Set aside is the &ldquo;Supplies&rdquo; share of each sale. Spent is what was actually bought, recorded as Materials or Supplies expenses.</p>
        <table className="ll-table" style={{ width: "100%" }}>
          <tbody>
            <Line label="Set aside from sales" cents={p.supplies.setAsideCents} />
            <Line label="Actually spent" cents={p.supplies.spentCents} />
            <Line label={p.supplies.differenceCents >= 0 ? "Set aside is ahead by" : "Spent is ahead of the set-aside by"} cents={Math.abs(p.supplies.differenceCents)} bold />
          </tbody>
        </table>

        <p style={{ fontWeight: 600, margin: "1.25rem 0 0.25rem" }}>Where the sales are split to</p>
        <p style={{ ...hint, marginBottom: "0.5rem" }}>
          These come from each listing&apos;s revenue split. Money set aside as &ldquo;Supplies&rdquo; here is not the same as the materials you actually bought, which go in Expenses. Compare the two to see if the set-aside is enough.
        </p>
        {p.shares.length === 0 ? <p style={hint}>No splits recorded in this period.</p> : (
          <table className="ll-table" style={{ width: "100%" }}>
            <thead><tr><th>Payee</th><th style={num}>Owed</th><th style={num}>Paid</th></tr></thead>
            <tbody>
              {p.shares.map((s) => (
                <tr key={s.name}><td>{s.name}{s.member && <span style={hint}> member</span>}</td><td style={num}>{dollars(s.owed)}</td><td style={num}>{dollars(s.paid)}</td></tr>
              ))}
              <tr style={{ fontWeight: 700, borderTop: "1px solid var(--color-border)" }}><td>Total split</td><td colSpan={2} style={num}>{dollars(p.splitTotal)}</td></tr>
            </tbody>
          </table>
        )}
        <p style={{ ...hint, marginTop: "0.75rem" }}>
          Splits are figured on item prices before fees. Revenue minus costs minus splits = <strong>{dollars(p.afterShares)}</strong>. A negative number usually means the fee and postage are being paid out of money already promised in splits.
        </p>
      </div>

      <div className="card--accent" style={{ borderLeftColor: "var(--color-river-blue)" }}>
        <p style={{ fontWeight: 700, color: "var(--color-river-blue)", marginBottom: "0.5rem" }}>People</p>
        <p style={{ marginBottom: "0.25rem" }}><strong>{people.hours.toLocaleString()}</strong> hours logged in {people.entries} entries.</p>
        <p style={{ marginBottom: "0.25rem" }}>
          Members earned <strong>{dollars(people.memberShareCents)}</strong> from splits
          {people.effectiveHourlyCents !== null
            ? <>, about <strong>{dollars(people.effectiveHourlyCents)} an hour</strong> across everyone&apos;s logged hours.</>
            : <>. Log hours to see an hourly figure.</>}
        </p>
        <p style={{ ...hint, marginBottom: "0.75rem" }}>The hourly figure is an estimate. It spreads member earnings (including shares held for a child) over every hour logged, whoever did them.</p>
        {people.byMember.length > 0 && (
          <p style={{ fontSize: "0.85rem" }}>By member: {people.byMember.map((m) => `${m.name} ${m.hours}h`).join(" · ")}</p>
        )}
        {people.byActivity.length > 0 && (
          <p style={{ fontSize: "0.85rem" }}>By activity: {people.byActivity.map((a) => `${a.activity} ${a.hours}h`).join(" · ")}</p>
        )}
      </div>

      <div className="card--accent" style={{ borderLeftColor: "var(--color-teal-accent)" }}>
        <p style={{ fontWeight: 700, color: "var(--color-teal-accent)", marginBottom: "0.5rem" }}>Planet</p>
        {planet.taggedCents === 0 ? (
          <p style={hint}>Tag your expenses (local, recycled, new, shipped from far) and this will show how your spending lands.</p>
        ) : (
          <>
            <p style={{ marginBottom: "0.5rem" }}>
              <strong>{planet.localOrRecycledPct}%</strong> of tagged spending ({dollars(planet.localOrRecycledCents)} of {dollars(planet.taggedCents)}) was local or recycled.
            </p>
            <p style={{ fontSize: "0.85rem", marginBottom: "0.5rem" }}>
              {planet.byTag.map((t) => `${TAG_LABEL[t.tag] ?? t.tag} ${dollars(t.cents)}`).join(" · ")}
            </p>
          </>
        )}
        {planet.quantities.length > 0 && (
          <p style={{ fontSize: "0.85rem" }}>Measured: {planet.quantities.map((q) => `${q.qty.toLocaleString()} ${q.unit}`).join(" · ")}</p>
        )}
      </div>

      <div className="card--accent" style={{ borderLeftColor: "var(--color-limestone)" }}>
        <p style={{ fontWeight: 700, marginBottom: "0.5rem" }}>Ownership</p>
        <p style={{ marginBottom: "0.25rem" }}><strong>{ownership.members}</strong> member{ownership.members === 1 ? "" : "s"}; {ownership.payeesWithAccountHolders} payee{ownership.payeesWithAccountHolders === 1 ? "" : "s"} with an account holder.</p>
        <p>
          {ownership.memberSharePctOfSales !== null
            ? <><strong>{ownership.memberSharePctOfSales}%</strong> of item sales went (or is owed) to members.</>
            : "No sales in this period yet."}
        </p>
      </div>
    </div>
  );
}
