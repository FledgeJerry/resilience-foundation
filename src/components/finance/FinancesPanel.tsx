"use client";

import { useState } from "react";
import ReportView from "./ReportView";
import ExpensesView from "./ExpensesView";
import TimeView from "./TimeView";

export type Period = { from: string; to: string };
export type ListingOption = { id: string; title: string };

const iso = (d: Date) => d.toISOString().slice(0, 10);

function preset(name: "year" | "month" | "last-month" | "all"): Period {
  const now = new Date();
  const y = now.getFullYear();
  const m = now.getMonth();
  if (name === "year") return { from: `${y}-01-01`, to: `${y}-12-31` };
  if (name === "month") return { from: iso(new Date(Date.UTC(y, m, 1))), to: iso(new Date(Date.UTC(y, m + 1, 0))) };
  if (name === "last-month") return { from: iso(new Date(Date.UTC(y, m - 1, 1))), to: iso(new Date(Date.UTC(y, m, 0))) };
  return { from: "2020-01-01", to: `${y}-12-31` };
}

export const dollars = (cents: number) => `${cents < 0 ? "−" : ""}$${(Math.abs(cents) / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

// Report, expenses and hours for one co-op, over one shared date range.
export default function FinancesPanel({ coopId, isOwner, listings, readOnly = false }: { coopId: string; isOwner: boolean; listings: ListingOption[]; readOnly?: boolean }) {
  const [view, setView] = useState<"report" | "expenses" | "time">("report");
  const [period, setPeriod] = useState<Period>(preset("year"));
  // bumped by the add/edit views so the report reloads when the data changes
  const [version, setVersion] = useState(0);

  const tab = (id: typeof view, label: string) => (
    <button key={id} className={`tab-btn ${view === id ? "active" : ""}`} onClick={() => setView(id)}>{label}</button>
  );
  const input = { padding: "0.35rem 0.5rem", fontSize: "0.85rem" } as const;

  return (
    <div>
      <div style={{ display: "flex", gap: "0.75rem", flexWrap: "wrap", alignItems: "center", marginBottom: "1rem" }}>
        <div className="tab-bar" style={{ margin: 0 }}>{tab("report", "Report")}{tab("expenses", "Expenses")}{tab("time", "Hours")}</div>
        <div style={{ display: "flex", gap: "0.4rem", flexWrap: "wrap", alignItems: "center", marginLeft: "auto" }}>
          <button className="btn btn--ghost btn--sm" onClick={() => setPeriod(preset("month"))}>This month</button>
          <button className="btn btn--ghost btn--sm" onClick={() => setPeriod(preset("last-month"))}>Last month</button>
          <button className="btn btn--ghost btn--sm" onClick={() => setPeriod(preset("year"))}>This year</button>
          <button className="btn btn--ghost btn--sm" onClick={() => setPeriod(preset("all"))}>All time</button>
          <input type="date" aria-label="From" value={period.from} style={input} onChange={(e) => e.target.value && setPeriod({ ...period, from: e.target.value })} />
          <span>to</span>
          <input type="date" aria-label="To" value={period.to} style={input} onChange={(e) => e.target.value && setPeriod({ ...period, to: e.target.value })} />
        </div>
      </div>

      {!readOnly && <p style={{ fontSize: "0.8rem", color: "var(--color-text-muted)", marginBottom: "1rem" }}>These books are open to everyone signed in. <a href="/finances">See other co-ops&apos; books</a>.</p>}

      {view === "report" && <ReportView coopId={coopId} period={period} version={version} />}
      {view === "expenses" && <ExpensesView coopId={coopId} isOwner={isOwner} readOnly={readOnly} period={period} listings={listings} onChange={() => setVersion((v) => v + 1)} />}
      {view === "time" && <TimeView coopId={coopId} isOwner={isOwner} readOnly={readOnly} period={period} onChange={() => setVersion((v) => v + 1)} />}
    </div>
  );
}
