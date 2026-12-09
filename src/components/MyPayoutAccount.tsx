"use client";

import { useEffect, useState } from "react";

// The signed-in member's own Stripe account, where their share of sales is sent.
export default function MyPayoutAccount({ onChange }: { onChange?: () => void }) {
  const [state, setState] = useState<{ started: boolean; ready: boolean } | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    fetch("/api/me/stripe/status")
      .then(async (r) => (r.ok ? r.json() : null))
      .then((s) => { setState(s); if (s) onChange?.(); });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function start() {
    setBusy(true);
    try {
      const res = await fetch("/api/me/stripe/onboard", { method: "POST" });
      const data = await res.json();
      if (data.url) window.location.href = data.url;
      else alert(data.error || "Could not start Stripe setup");
    } catch {
      alert("Could not start Stripe setup");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="card" style={{ marginBottom: "2rem" }}>
      <p style={{ fontWeight: 600, marginBottom: "0.5rem" }}>My payout account</p>
      <p style={{ fontSize: "0.85rem", color: "var(--color-text-secondary)", marginBottom: "1rem" }}>
        Your own Stripe account, so your share of a sale can be sent to you. Stripe collects your bank and identity
        details directly; this site never sees them. If you hold an account for someone else, such as a child, set it up here too.
      </p>
      {state === null ? (
        <p style={{ color: "var(--color-text-muted)" }}>Checking…</p>
      ) : state.ready ? (
        <p style={{ color: "var(--color-teal-accent)" }}>✓ Ready to receive payouts.</p>
      ) : (
        <button className="btn btn--primary" disabled={busy} onClick={start}>
          {state.started ? "Finish Stripe setup" : "Set up my payout account"}
        </button>
      )}
    </div>
  );
}
