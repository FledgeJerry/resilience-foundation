"use client";

import { Suspense, useEffect, useState } from "react";
import { useSession } from "next-auth/react";
import { useRouter, useSearchParams } from "next/navigation";
import { slugify } from "@/lib/slugify";
import ListingEditor from "@/components/ListingEditor";
import WorkerPicker from "@/components/WorkerPicker";
import ShippingLabel, { type LabelFields } from "@/components/ShippingLabel";
import FinancesPanel from "@/components/finance/FinancesPanel";
import ShipFromCard from "@/components/ShipFromCard";
import MyPayoutAccount from "@/components/MyPayoutAccount";
import PayeesPanel, { type Payee, type PayeeLabel } from "@/components/PayeesPanel";
import type { LabelTotal } from "@/lib/allocationSummary";

type Coop = {
  id: string; name: string; role: string;
  contactEmail?: string | null;
  slug?: string | null; tagline?: string | null; logoUrl?: string | null;
  shipFromName?: string | null; shipFromStreet?: string | null; shipFromCity?: string | null;
  shipFromState?: string | null; shipFromZip?: string | null; shipFromPhone?: string | null;
};
type SplitRule = { id?: string; label: string; payeeId?: string | null; isWorker?: boolean; unitType: "PERCENT" | "FIXED_CENTS"; value: number };
// input holds the raw text as typed, kept separate from value (cents/basis-points) so
// reformatting on every keystroke doesn't fight the user mid-type (e.g. entering "10").
type SplitDraftRow = SplitRule & { input: string };
type Listing = {
  id: string; title: string; description: string | null; type: "PHYSICAL" | "DIGITAL" | "SERVICE";
  priceCents: number; images: string[]; status: "DRAFT" | "ACTIVE" | "ARCHIVED";
  inventory: number | null; deliveryInstructions: string | null; weightOz: number | null; splitRules: SplitRule[];
};
type Allocation = {
  id: string; label: string; amountCents: number; paidOut: boolean; isWorker: boolean; workerUnits: number | null;
  order: { buyerName: string | null; channel: "STRIPE" | "MANUAL"; createdAt: string; listing: { title: string } };
  payee: { name: string; holderUser: { name: string | null; email: string } | null } | null;
};

type OrderRow = LabelFields & {
  id: string; status: "PENDING" | "PAID" | "FULFILLED" | "REFUNDED" | "CANCELLED"; quantity: number; amountTotalCents: number; channel: "STRIPE" | "MANUAL"; note: string | null;
  buyerName: string | null; buyerEmail: string | null; shippingAddress: string | null; shippingCents: number; pickup: boolean; applicationFeeCents: number; createdAt: string; listing: { title: string; splitRules: { id: string }[] };
  allocations: { paidOut: boolean; isWorker: boolean; payeeId: string | null; workerUnits: number | null; payee: { name: string } | null }[];
};

const WORKER = "worker";

// An order involves a worker if it has a worker share, or its item has one now.
function hasWorkerShare(o: OrderRow) {
  return o.allocations.some((a) => a.isWorker) || (o.listing.splitRules.length > 0 && (o.status === "PAID" || o.status === "FULFILLED"));
}
function needsWorker(o: OrderRow) {
  const shares = o.allocations.filter((a) => a.isWorker);
  return hasWorkerShare(o) && (shares.length === 0 || shares.some((a) => !a.payeeId));
}

const EMPTY_FORM = {
  title: "", description: "", type: "PHYSICAL" as Listing["type"],
  price: "", inventory: "", deliveryInstructions: "", weightOz: "",
};

function dollars(cents: number) {
  return `$${(cents / 100).toFixed(2)}`;
}

// useSearchParams() needs a Suspense boundary or the production build fails.
export default function MarketplaceManagePage() {
  return (
    <Suspense fallback={<p style={{ color: "var(--color-text-muted)" }}>Loading…</p>}>
      <MarketplaceManage />
    </Suspense>
  );
}

function MarketplaceManage() {
  const { status } = useSession();
  const router = useRouter();
  const searchParams = useSearchParams();
  const coopIdParam = searchParams.get("coopId");

  const [coops, setCoops] = useState<Coop[]>([]);
  const [coopId, setCoopId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<"listings" | "orders" | "storefront" | "payouts" | "finances">(searchParams.get("tab") === "payouts" ? "payouts" : searchParams.get("tab") === "finances" ? "finances" : "listings");
  const [orders, setOrders] = useState<OrderRow[]>([]);
  const [toFulfillOnly, setToFulfillOnly] = useState(false);

  const [listings, setListings] = useState<Listing[]>([]);
  const [connect, setConnect] = useState<{ onboarded: boolean; accountId: string | null } | null>(null);
  const [allocations, setAllocations] = useState<Allocation[]>([]);
  const [unpaidOnly, setUnpaidOnly] = useState(true);
  const [payResult, setPayResult] = useState<{ ok: boolean; text: string } | null>(null);
  const [payingKey, setPayingKey] = useState<string | null>(null);
  const [labelTotals, setLabelTotals] = useState<LabelTotal[]>([]);
  const [payeeData, setPayeeData] = useState<{ payees: Payee[]; labels: PayeeLabel[] }>({ payees: [], labels: [] });
  const [splitError, setSplitError] = useState("");
  const [needsWorkerOnly, setNeedsWorkerOnly] = useState(false);
  const [workerFor, setWorkerFor] = useState<{ id: string; fulfil: boolean } | null>(null);
  const [manualWorker, setManualWorker] = useState("");

  const [form, setForm] = useState(EMPTY_FORM);
  const [creating, setCreating] = useState(false);
  const [formError, setFormError] = useState("");
  const [editingSplits, setEditingSplits] = useState<string | null>(null);
  const [editingListing, setEditingListing] = useState<string | null>(null);
  const [splitDraft, setSplitDraft] = useState<SplitDraftRow[]>([]);
  const [uploadingFor, setUploadingFor] = useState<string | null>(null);
  const [manualSaleFor, setManualSaleFor] = useState<string | null>(null);
  const [manualQty, setManualQty] = useState("1");
  const [manualBuyer, setManualBuyer] = useState("");
  const [manualNote, setManualNote] = useState("");
  const [manualSaving, setManualSaving] = useState(false);
  const [manualError, setManualError] = useState("");

  const [slugDraft, setSlugDraft] = useState("");
  const [taglineDraft, setTaglineDraft] = useState("");
  const [storefrontSaved, setStorefrontSaved] = useState(false);
  const [logoBusy, setLogoBusy] = useState(false);

  useEffect(() => {
    if (status === "unauthenticated") { router.push("/login"); return; }
    if (status !== "authenticated") return;
    fetch("/api/coops").then((r) => r.json()).then((data: Coop[]) => {
      setCoops(data);
      if (coopIdParam && data.some((c) => c.id === coopIdParam)) setCoopId(coopIdParam);
      else if (data.length === 1) setCoopId(data[0].id);
      setLoading(false);
    });
  }, [status, router, coopIdParam]);

  const activeCoop = coops.find((c) => c.id === coopId) ?? null;

  useEffect(() => {
    if (activeCoop) {
      setSlugDraft(activeCoop.slug ?? slugify(activeCoop.name));
      setTaglineDraft(activeCoop.tagline ?? "");
    }
  }, [activeCoop]);

  function refreshListings(id: string) {
    fetch(`/api/marketplace/listings?coopId=${id}`).then((r) => r.json()).then(setListings);
  }
  function refreshConnect(id: string) {
    fetch(`/api/coops/${id}/connect/status`).then((r) => r.json()).then(setConnect);
  }
  function refreshAllocations(id: string, unpaid: boolean) {
    fetch(`/api/marketplace/coops/${id}/allocations/summary`).then(async (r) => setLabelTotals(r.ok ? await r.json() : []));
    fetch(`/api/marketplace/coops/${id}/allocations?unpaidOnly=${unpaid}`).then((r) => r.json()).then(setAllocations);
  }

  function refreshPayees(id: string) {
    fetch(`/api/marketplace/coops/${id}/payees`).then(async (r) => setPayeeData(r.ok ? await r.json() : { payees: [], labels: [] }));
  }

  useEffect(() => {
    if (!coopId) return;
    setPayeeData({ payees: [], labels: [] });
    refreshPayees(coopId);
    refreshListings(coopId);
    refreshConnect(coopId);
  }, [coopId]);

  useEffect(() => {
    if (!coopId || tab !== "orders") return;
    setOrders([]);
    setWorkerFor(null);
    refreshPayees(coopId);
    fetch(`/api/marketplace/coops/${coopId}/orders`).then(async (r) => { if (r.ok) setOrders(await r.json()); });
  }, [coopId, tab]);

  useEffect(() => {
    if (!coopId || tab !== "payouts") return;
    refreshPayees(coopId);
    refreshAllocations(coopId, unpaidOnly);
  }, [coopId, tab, unpaidOnly]);

  async function handleCreateListing() {
    if (!coopId) return;
    setFormError("");
    const priceCents = Math.round(Number(form.price) * 100);
    if (!form.title.trim()) return setFormError("Title is required");
    if (!priceCents || priceCents <= 0) return setFormError("Enter a valid price");

    setCreating(true);
    const res = await fetch("/api/marketplace/listings", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        coopId,
        title: form.title,
        description: form.description,
        type: form.type,
        priceCents,
        inventory: form.type === "PHYSICAL" && form.inventory !== "" ? Number(form.inventory) : null,
        deliveryInstructions: form.deliveryInstructions,
        weightOz: form.type === "PHYSICAL" && form.weightOz !== "" ? Number(form.weightOz) : null,
      }),
    });
    const data = await res.json();
    setCreating(false);
    if (!res.ok) return setFormError(data.error || "Something went wrong");
    setForm(EMPTY_FORM);
    refreshListings(coopId);
  }

  async function handleStatusChange(listing: Listing, newStatus: Listing["status"]) {
    if (!coopId) return;
    await fetch(`/api/marketplace/listings/${listing.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: newStatus }),
    });
    refreshListings(coopId);
  }

  async function handleDeleteListing(listing: Listing) {
    if (!coopId) return;
    const res = await fetch(`/api/marketplace/listings/${listing.id}`, { method: "DELETE" });
    if (res.ok) refreshListings(coopId);
    else {
      const data = await res.json();
      alert(data.error || "Could not delete listing");
    }
  }

  async function handleUploadImage(listing: Listing, file: File) {
    if (!coopId) return;
    setUploadingFor(listing.id);
    const fd = new FormData();
    fd.append("file", file);
    fd.append("coopId", coopId);
    const res = await fetch("/api/marketplace/upload", { method: "POST", body: fd });
    const data = await res.json();
    setUploadingFor(null);
    if (!res.ok) return alert(data.error || "Upload failed");
    await fetch(`/api/marketplace/listings/${listing.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ images: [...listing.images, data.url] }),
    });
    refreshListings(coopId);
  }

  function openManualSale(listing: Listing) {
    setManualSaleFor(listing.id);
    setManualQty("1");
    setManualBuyer("");
    setManualNote("");
    setManualWorker("");
    setManualError("");
    if (coopId) refreshPayees(coopId);
  }

  async function submitManualSale(listing: Listing) {
    if (!coopId) return;
    setManualError("");
    setManualSaving(true);
    const res = await fetch(`/api/marketplace/listings/${listing.id}/manual-sale`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ quantity: Number(manualQty) || 1, buyerName: manualBuyer, note: manualNote, workerPayeeId: manualWorker || null }),
    });
    const data = await res.json();
    setManualSaving(false);
    if (!res.ok) return setManualError(data.error || "Something went wrong");
    setManualSaleFor(null);
    refreshListings(coopId);
  }

  function openSplitEditor(listing: Listing) {
    setEditingSplits(listing.id);
    setSplitError("");
    if (coopId) refreshPayees(coopId);
    setSplitDraft(listing.splitRules.map((r) => ({ ...r, input: (r.value / 100).toFixed(2) })));
  }

  async function saveSplits(listing: Listing) {
    if (!coopId) return;
    const rules = splitDraft.map((row) => ({ payeeId: row.payeeId, isWorker: !!row.isWorker, unitType: row.unitType, value: row.value }));
    if (rules.some((r) => !r.payeeId && !r.isWorker)) return setSplitError("Choose a payee for every split");
    const res = await fetch(`/api/marketplace/listings/${listing.id}/splits`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ rules }),
    });
    if (!res.ok) return setSplitError((await res.json()).error || "Could not save the splits");
    setEditingSplits(null);
    refreshListings(coopId);
  }

  async function handleConnectOnboard() {
    if (!coopId) return;
    const res = await fetch(`/api/coops/${coopId}/connect/onboard`, { method: "POST" });
    const data = await res.json();
    if (data.url) window.location.href = data.url;
    else alert(data.error || "Could not start onboarding");
  }

  async function handleConnectReplace() {
    if (!coopId) return;
    if (!window.confirm("Disconnect this co-op's Stripe account? Online checkout stops until you connect a new one. Nothing is deleted at Stripe.")) return;
    const res = await fetch(`/api/coops/${coopId}/connect/replace`, { method: "POST" });
    if (!res.ok) return alert((await res.json()).error || "Could not disconnect");
    refreshConnect(coopId);
  }

  async function saveStorefront() {
    if (!coopId) return;
    const res = await fetch("/api/coops", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ coopId, slug: slugDraft, tagline: taglineDraft }),
    });
    const data = await res.json();
    if (!res.ok) return alert(data.error || "Could not save");
    setCoops((cs) => cs.map((c) => (c.id === coopId ? { ...c, slug: data.slug, tagline: data.tagline } : c)));
    setStorefrontSaved(true);
    setTimeout(() => setStorefrontSaved(false), 2000);
  }

  // Pass a file to set the shop's logo, or null to remove it.
  async function saveLogo(file: File | null) {
    if (!coopId) return;
    setLogoBusy(true);
    try {
      let logoUrl: string | null = null;
      if (file) {
        const fd = new FormData();
        fd.append("file", file);
        fd.append("coopId", coopId);
        const upload = await fetch("/api/marketplace/upload", { method: "POST", body: fd });
        const uploaded = await upload.json();
        if (!upload.ok) return alert(uploaded.error || "Upload failed");
        logoUrl = uploaded.url;
      }
      const res = await fetch("/api/coops", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ coopId, logoUrl: logoUrl ?? "" }),
      });
      if (!res.ok) return alert("Could not save the logo");
      setCoops((cs) => cs.map((c) => (c.id === coopId ? { ...c, logoUrl } : c)));
    } catch {
      alert("Could not save the logo");
    } finally {
      setLogoBusy(false);
    }
  }

  async function setFulfilled(order: OrderRow, fulfilled: boolean) {
    const res = await fetch(`/api/marketplace/orders/${order.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ fulfilled }),
    });
    const data = await res.json();
    if (!res.ok) return alert(data.error || "Could not update the order");
    setOrders((list) => list.map((o) => (o.id === order.id ? { ...o, status: data.status } : o)));
    if (fulfilled && data.trackingEmailed) await reloadOrders();
  }

  async function reloadOrders() {
    const res = await fetch(`/api/marketplace/coops/${coopId}/orders`);
    if (res.ok) setOrders(await res.json());
  }

  async function saveWorkers(order: OrderRow, workers: { payeeId: string; quantity: number }[], fulfil: boolean) {
    // Nothing named and nothing to clear: don't touch the splits.
    if (workers.length || order.allocations.some((a) => a.isWorker && a.payeeId)) {
      const res = await fetch(`/api/marketplace/orders/${order.id}/workers`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ workers }),
      });
      if (!res.ok) return alert((await res.json()).error || "Could not save the worker");
    }
    if (fulfil) await setFulfilled(order, true);
    setWorkerFor(null);
    await reloadOrders();
  }

  async function deleteOrder(order: OrderRow) {
    const warnings = [`Permanently delete this order for ${order.quantity} × ${order.listing.title}? Its revenue splits are deleted too.`];
    if (order.allocations.some((a) => a.paidOut)) warnings.push("Some of its splits are marked PAID — that payment record will be lost.");
    if (order.channel === "STRIPE") warnings.push("This does NOT refund the buyer. Refund in Stripe first if you need to.");
    if (!window.confirm(warnings.join("\n\n"))) return;
    const res = await fetch(`/api/marketplace/orders/${order.id}`, { method: "DELETE" });
    if (!res.ok) return alert((await res.json()).error || "Could not delete the order");
    // reload, since shipping and fees can move to another line and stock changes
    const updated = await fetch(`/api/marketplace/coops/${coopId}/orders`);
    if (updated.ok) setOrders(await updated.json());
    if (coopId) refreshListings(coopId);
  }

  async function payPayee(t: LabelTotal, name: string) {
    if (!coopId) return;
    if (!window.confirm(`Send ${dollars(t.owedCents)} to ${name} through Stripe now? This moves real money from the platform balance and can't be undone here.`)) return;
    setPayingKey(t.key);
    setPayResult(null);
    try {
      const res = await fetch(`/api/marketplace/coops/${coopId}/payees/${t.key}/pay`, { method: "POST" });
      const data = await res.json().catch(() => null);
      if (res.ok && data) setPayResult({ ok: true, text: `Sent ${dollars(data.amountCents)} to ${name}. Stripe transfer ${data.transferId}` });
      else setPayResult({ ok: false, text: data?.error || `Payment failed (server said ${res.status}). Nothing was confirmed; check Transfers in Stripe.` });
    } catch {
      setPayResult({ ok: false, text: "Could not reach the server. Check Transfers in Stripe before trying again." });
    } finally {
      setPayingKey(null);
      refreshAllocations(coopId, unpaidOnly);
    }
  }

  async function togglePaidOut(allocation: Allocation) {
    if (!coopId) return;
    const res = await fetch(`/api/marketplace/allocations/${allocation.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ paidOut: !allocation.paidOut }),
    });
    if (!res.ok) return alert((await res.json()).error || "Could not update");
    refreshAllocations(coopId, unpaidOnly);
  }

  if (loading) return <p style={{ color: "var(--color-text-muted)" }}>Loading…</p>;

  if (coops.length === 0) {
    return <p style={{ color: "var(--color-text-muted)" }}>You need to be part of a co-op first — start your <a href="/handbook">handbook</a> to create one.</p>;
  }

  if (coops.length > 1 && !coopId) {
    return (
      <div style={{ maxWidth: "480px" }}>
        <span className="eyebrow">Your Co-ops</span>
        <h1 style={{ marginBottom: "1.5rem" }}>Which co-op&apos;s shop?</h1>
        <div style={{ display: "flex", flexDirection: "column", gap: "0.75rem" }}>
          {coops.map((c) => (
            <button key={c.id} onClick={() => setCoopId(c.id)} style={{ background: "var(--color-surface-raised)", border: "1px solid var(--color-border)", borderRadius: "8px", padding: "1rem", textAlign: "left", cursor: "pointer", width: "100%" }}>
              <p style={{ fontWeight: 600, margin: 0 }}>{c.name}</p>
              <p style={{ fontSize: "0.8rem", color: "var(--color-text-muted)", margin: 0, textTransform: "lowercase" }}>{c.role}</p>
            </button>
          ))}
        </div>
      </div>
    );
  }

  const isOwner = activeCoop?.role === "OWNER";

  return (
    <div>
      <span className="eyebrow">{activeCoop?.name}</span>
      <h1 style={{ marginBottom: "0.5rem" }}>Co-op Marketplace</h1>
      {coops.length > 1 && (
        <button onClick={() => setCoopId(null)} style={{ background: "none", border: "none", cursor: "pointer", color: "var(--color-text-muted)", fontSize: "0.8rem", padding: 0, marginBottom: "1.5rem", fontFamily: "var(--font-sans)" }}>
          Switch co-op
        </button>
      )}

      <div className="tabs">
        {(["listings", "orders", "storefront", "payouts", "finances"] as const).map((t) => (
          <button key={t} className={`tab-btn ${tab === t ? "active" : ""}`} onClick={() => setTab(t)}>
            {t === "listings" ? "Listings" : t === "orders" ? "Orders" : t === "storefront" ? "Storefront" : t === "finances" ? "Finances" : "Payouts"}
          </button>
        ))}
      </div>

      {tab === "listings" && (
        <div>
          {!connect?.onboarded && (
            <div className="alert alert--info" style={{ marginBottom: "1.5rem" }}>
              Set up payouts in the <button onClick={() => setTab("payouts")} style={{ background: "none", border: "none", color: "inherit", textDecoration: "underline", cursor: "pointer", padding: 0, font: "inherit" }}>Payouts</button> tab before any listing can go live.
            </div>
          )}

          <div className="card" style={{ marginBottom: "2rem" }}>
            <p style={{ fontWeight: 600, marginBottom: "1rem" }}>Add a listing</p>
            {formError && <div className="alert alert--error" style={{ marginBottom: "1rem" }}>{formError}</div>}
            <div className="form-group">
              <label>Title</label>
              <input type="text" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
            </div>
            <div className="form-group">
              <label>Description</label>
              <textarea value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "1rem" }}>
              <div className="form-group">
                <label>Type</label>
                <select value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value as Listing["type"] })}>
                  <option value="PHYSICAL">Physical good</option>
                  <option value="DIGITAL">Digital</option>
                  <option value="SERVICE">Service</option>
                </select>
              </div>
              <div className="form-group">
                <label>Price (USD)</label>
                <input type="number" step="0.01" min="0" value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })} />
              </div>
            </div>
            {form.type === "PHYSICAL" && (
              <div className="form-group">
                <label>Inventory (leave blank if untracked)</label>
                <input type="number" min="0" value={form.inventory} onChange={(e) => setForm({ ...form, inventory: e.target.value })} />
              </div>
            )}
            {form.type === "PHYSICAL" && (
              <div className="form-group">
                <label>Weight in ounces (for shipping labels)</label>
                <input type="number" min="0" step="0.1" value={form.weightOz} onChange={(e) => setForm({ ...form, weightOz: e.target.value })} placeholder="e.g. 4" />
              </div>
            )}
            {form.type !== "PHYSICAL" && (
              <div className="form-group">
                <label>Delivery instructions (sent to the buyer after purchase)</label>
                <textarea value={form.deliveryInstructions} onChange={(e) => setForm({ ...form, deliveryInstructions: e.target.value })} />
              </div>
            )}
            <button className="btn btn--primary" disabled={creating} onClick={handleCreateListing}>
              {creating ? "Adding…" : "Add listing"}
            </button>
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
            {listings.length === 0 && <p style={{ color: "var(--color-text-muted)" }}>No listings yet.</p>}
            {listings.map((listing) => {
              const splitTotalCents = listing.splitRules.reduce(
                (sum, r) => sum + (r.unitType === "FIXED_CENTS" ? r.value : Math.round((r.value / 10000) * listing.priceCents)),
                0
              );
              return (
                <div key={listing.id} className="card">
                  {editingListing === listing.id && coopId ? (
                    <ListingEditor listing={listing} coopId={coopId}
                      onCancel={() => setEditingListing(null)}
                      onDone={() => { setEditingListing(null); refreshListings(coopId); }} />
                  ) : (
                  <>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: "1rem" }}>
                    <div>
                      <p style={{ fontWeight: 600, margin: "0 0 0.25rem" }}>{listing.title}</p>
                      <p style={{ fontSize: "0.85rem", color: "var(--color-text-secondary)", margin: "0 0 0.4rem" }}>
                        {dollars(listing.priceCents)} · {listing.type.toLowerCase()}
                        {listing.inventory != null && ` · ${listing.inventory} in stock`}
                      </p>
                      <span className={`badge badge--${listing.status === "ACTIVE" ? "teal" : listing.status === "DRAFT" ? "muted" : "danger"}`}>
                        {listing.status}
                      </span>
                    </div>
                    <div style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap", justifyContent: "flex-end" }}>
                      {listing.status !== "ACTIVE" && (
                        <button className="btn btn--ghost btn--sm" onClick={() => handleStatusChange(listing, "ACTIVE")}>Activate</button>
                      )}
                      {listing.status === "ACTIVE" && (
                        <button className="btn btn--ghost btn--sm" onClick={() => handleStatusChange(listing, "ARCHIVED")}>Archive</button>
                      )}
                      <button className="btn btn--ghost btn--sm" onClick={() => setEditingListing(listing.id)}>Edit</button>
                      <button className="btn btn--ghost btn--sm" onClick={() => handleDeleteListing(listing)}>Delete</button>
                    </div>
                  </div>

                  <div style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap", marginTop: "0.75rem" }}>
                    {listing.images.map((src) => (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img key={src} src={src} alt="" style={{ width: "56px", height: "56px", objectFit: "cover", borderRadius: "6px", border: "1px solid var(--color-border)" }} />
                    ))}
                    <label className="btn btn--ghost btn--sm" style={{ cursor: "pointer" }}>
                      {uploadingFor === listing.id ? "Uploading…" : "+ Photo"}
                      <input type="file" accept="image/*" style={{ display: "none" }} onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) handleUploadImage(listing, file);
                        e.target.value = "";
                      }} />
                    </label>
                  </div>

                  <hr className="divider" style={{ margin: "1rem 0" }} />

                  {manualSaleFor === listing.id ? (
                    <div style={{ marginBottom: "1rem" }}>
                      <p style={{ fontSize: "0.8rem", fontWeight: 600, color: "var(--color-text-secondary)", marginBottom: "0.5rem" }}>
                        Record a sale made in person (cash, Venmo, at a table, etc.) — no card payment involved.
                      </p>
                      {manualError && <div className="alert alert--error" style={{ marginBottom: "0.5rem" }}>{manualError}</div>}
                      <div style={{ display: "flex", gap: "0.5rem", alignItems: "center", flexWrap: "wrap" }}>
                        <input type="text" inputMode="numeric" pattern="[0-9]*" aria-label="Quantity" value={manualQty} onFocus={(e) => e.target.select()} onChange={(e) => setManualQty(e.target.value.replace(/\D/g, ""))} style={{ width: "80px" }} placeholder="Qty" />
                        <input type="text" value={manualBuyer} onChange={(e) => setManualBuyer(e.target.value)} style={{ flex: 1, minWidth: "140px" }} placeholder="Buyer name (optional)" />
                        <input type="text" value={manualNote} onChange={(e) => setManualNote(e.target.value)} style={{ flex: 1, minWidth: "140px" }} placeholder="Size / notes (optional)" />
                        {listing.splitRules.some((r) => r.isWorker) && (
                          <select aria-label="Worker who made it" value={manualWorker} onChange={(e) => setManualWorker(e.target.value)} style={{ width: "auto" }}>
                            <option value="">Worker not known yet</option>
                            {payeeData.payees.map((p) => <option key={p.id} value={p.id}>Made by {p.name}</option>)}
                          </select>
                        )}
                        <button className="btn btn--secondary btn--sm" disabled={manualSaving} onClick={() => submitManualSale(listing)}>
                          {manualSaving ? "Recording…" : "Record sale"}
                        </button>
                        <button className="btn btn--ghost btn--sm" onClick={() => setManualSaleFor(null)}>Cancel</button>
                      </div>
                    </div>
                  ) : (
                    <button className="btn btn--ghost btn--sm" style={{ marginBottom: "1rem" }} onClick={() => openManualSale(listing)}>
                      Record in-person sale
                    </button>
                  )}

                  {editingSplits === listing.id ? (
                    <div>
                      <p style={{ fontSize: "0.8rem", fontWeight: 600, color: "var(--color-text-secondary)", marginBottom: "0.5rem" }}>
                        How this sale&apos;s proceeds get divided internally (bookkeeping only — no money moves automatically yet):
                      </p>
                      {splitError && <div className="alert alert--error" style={{ marginBottom: "0.5rem" }}>{splitError}</div>}
                      {payeeData.payees.length === 0 && (
                        <div className="alert alert--info" style={{ marginBottom: "0.5rem" }}>
                          No payees yet. {isOwner ? "Add them" : "Ask the co-op owner to add them"} in the Payouts tab first.
                        </div>
                      )}
                      {splitDraft.map((rule, i) => (
                        <div key={i} style={{ display: "flex", gap: "0.5rem", marginBottom: "0.5rem", alignItems: "center" }}>
                          <select aria-label="Payee" value={rule.isWorker ? WORKER : rule.payeeId ?? ""}
                            onChange={(e) => setSplitDraft((d) => d.map((r, j) => j === i ? { ...r, isWorker: e.target.value === WORKER, payeeId: e.target.value === WORKER ? null : e.target.value } : r))}
                            style={{ flex: 2, minWidth: 0 }}>
                            <option value="">{rule.label ? `Choose payee (was “${rule.label}”)` : "Choose payee…"}</option>
                            <option value={WORKER}>Worker (named per order)</option>
                            {payeeData.payees.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                          </select>
                          <select value={rule.unitType} onChange={(e) => setSplitDraft((d) => d.map((r, j) => j === i ? { ...r, unitType: e.target.value as SplitRule["unitType"] } : r))} style={{ flex: 1 }}>
                            <option value="FIXED_CENTS">$</option>
                            <option value="PERCENT">%</option>
                          </select>
                          <input type="text" inputMode="decimal" placeholder="0.00"
                            value={rule.input}
                            onChange={(e) => {
                              const text = e.target.value;
                              // FIXED_CENTS: dollars -> cents. PERCENT: percent -> basis points. Both are *100.
                              const n = parseFloat(text);
                              const value = Number.isFinite(n) ? Math.round(n * 100) : 0;
                              setSplitDraft((d) => d.map((r, j) => j === i ? { ...r, input: text, value } : r));
                            }}
                            style={{ flex: 1 }} />
                          <button className="btn-icon btn-icon--danger" onClick={() => setSplitDraft((d) => d.filter((_, j) => j !== i))}>✕</button>
                        </div>
                      ))}
                      <div style={{ display: "flex", gap: "0.5rem", marginTop: "0.75rem" }}>
                        <button className="btn btn--ghost btn--sm" onClick={() => setSplitDraft((d) => [...d, { label: "", unitType: "FIXED_CENTS", value: 0, input: "" }])}>+ Split</button>
                        <button className="btn btn--secondary btn--sm" onClick={() => saveSplits(listing)}>Save splits</button>
                        <button className="btn btn--ghost btn--sm" onClick={() => setEditingSplits(null)}>Cancel</button>
                      </div>
                    </div>
                  ) : (
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                      <p style={{ fontSize: "0.8rem", color: listing.splitRules.length > 0 ? "var(--color-text-muted)" : "var(--color-dome-gold)", margin: 0 }}>
                        {listing.splitRules.length > 0
                          ? `Split into ${listing.splitRules.length} categories (${dollars(splitTotalCents)} of ${dollars(listing.priceCents)})`
                          : "⚠ No revenue split set — sales won't be added to the payout ledger."}
                      </p>
                      <button className="btn btn--ghost btn--sm" onClick={() => openSplitEditor(listing)}>Edit split</button>
                    </div>
                  )}
                  </>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {tab === "orders" && (
        <div className="card">
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "1rem", flexWrap: "wrap", marginBottom: "1rem" }}>
            <p style={{ fontWeight: 600, margin: 0 }}>
              Recent orders — {orders.filter((o) => o.status === "PAID").length} to fulfill
            </p>
            <label style={{ display: "flex", alignItems: "center", gap: "0.4rem", fontSize: "0.8rem", margin: 0 }}>
              <input type="checkbox" checked={toFulfillOnly} onChange={(e) => setToFulfillOnly(e.target.checked)} style={{ width: "auto" }} />
              Not yet fulfilled only
            </label>
            <label style={{ display: "flex", alignItems: "center", gap: "0.4rem", fontSize: "0.8rem", margin: 0 }}>
              <input type="checkbox" checked={needsWorkerOnly} onChange={(e) => setNeedsWorkerOnly(e.target.checked)} style={{ width: "auto" }} />
              Needs a worker only ({orders.filter(needsWorker).length})
            </label>
          </div>
          {orders.some((o) => o.allocations.length === 0) && (
            <div className="alert alert--info" style={{ marginBottom: "1rem" }}>
              ⚠ {orders.filter((o) => o.allocations.length === 0).length} order(s) below have no revenue split, so nothing from them is in the payout ledger.
              Set a split on the item in the Listings tab to cover future sales.
            </div>
          )}
          {orders.length === 0 ? (
            <p style={{ color: "var(--color-text-muted)" }}>Nothing here yet.</p>
          ) : (
            <div style={{ overflowX: "auto" }}>
              <table className="ll-table">
                <thead>
                  <tr><th>Status</th><th>Worker</th><th>Date</th><th>Buyer</th><th>Item</th><th>Qty</th><th>Size / instructions</th><th>Ship to</th><th>Total</th><th>Sale</th><th></th></tr>
                </thead>
                <tbody>
                  {orders.filter((o) => (!toFulfillOnly || o.status === "PAID") && (!needsWorkerOnly || needsWorker(o))).map((o) => (
                    <tr key={o.id}>
                      <td>
                        {o.status === "PAID" || o.status === "FULFILLED" ? (
                          <>
                            <span className={`badge badge--${o.status === "FULFILLED" ? "teal" : "gold"}`}>
                              {o.status === "FULFILLED" ? "✓ Fulfilled" : "To fulfill"}
                            </span>
                            <br />
                            <button className="btn btn--ghost btn--sm" style={{ marginTop: "0.4rem", whiteSpace: "nowrap" }}
                              onClick={() => {
                                if (o.status !== "FULFILLED" && needsWorker(o)) setWorkerFor({ id: o.id, fulfil: true });
                                else setFulfilled(o, o.status !== "FULFILLED");
                              }}>
                              {o.status === "FULFILLED" ? "Undo" : "Mark fulfilled"}
                            </button>
                          </>
                        ) : (
                          <span className="badge badge--muted">{o.status.toLowerCase()}</span>
                        )}
                      </td>
                      <td>
                        {workerFor?.id === o.id ? (
                          <WorkerPicker quantity={o.quantity} payees={payeeData.payees}
                            initial={o.allocations.filter((a) => a.isWorker && a.payeeId).map((a) => ({ payeeId: a.payeeId!, quantity: a.workerUnits ?? o.quantity }))}
                            saveLabel={workerFor.fulfil ? "Save and mark fulfilled" : "Save"}
                            onSave={(workers) => saveWorkers(o, workers, workerFor.fulfil)}
                            onCancel={() => setWorkerFor(null)} />
                        ) : hasWorkerShare(o) ? (
                          <>
                            {o.allocations.filter((a) => a.isWorker && a.payee).map((a, i) => (
                              <div key={i}>{o.quantity > 1 ? `${a.workerUnits} × ` : ""}{a.payee!.name}</div>
                            ))}
                            {needsWorker(o) && <span className="badge badge--gold">Needs worker</span>}
                            <br />
                            <button className="btn btn--ghost btn--sm" style={{ marginTop: "0.4rem", whiteSpace: "nowrap" }}
                              onClick={() => setWorkerFor({ id: o.id, fulfil: false })}>
                              {needsWorker(o) ? "Set worker" : "Change"}
                            </button>
                          </>
                        ) : "—"}
                      </td>
                      <td>{new Date(o.createdAt).toLocaleString()}</td>
                      <td>{o.buyerName || "—"}{o.buyerEmail && <><br /><a href={`mailto:${o.buyerEmail}`}>{o.buyerEmail}</a></>}</td>
                      <td>
                        {o.listing.title}
                        {o.allocations.length === 0 && <><br /><span className="badge badge--gold">⚠ No split</span></>}
                      </td>
                      <td>{o.quantity}</td>
                      <td>{o.note || "—"}</td>
                      <td style={{ whiteSpace: "pre-line" }}>
                        {o.pickup ? "Local pickup" : o.shippingAddress || "—"}
                        {o.channel === "STRIPE" && !o.pickup && o.shippingAddress && (o.status === "PAID" || o.status === "FULFILLED") && (
                          <ShippingLabel orderId={o.id} label={o} onChange={reloadOrders} />
                        )}
                      </td>
                      <td style={{ fontVariantNumeric: "tabular-nums" }}>{dollars(o.amountTotalCents)}
                        {o.shippingCents > 0 && <><br />+ {dollars(o.shippingCents)} shipping</>}
                        {o.applicationFeeCents > 0 && <><br />− {dollars(o.applicationFeeCents)} card fee</>}
                      </td>
                      <td>{o.channel === "MANUAL" ? "In person" : "Online"}</td>
                      <td>{isOwner && <button className="btn btn--ghost btn--sm" onClick={() => deleteOrder(o)}>Delete</button>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {tab === "storefront" && (
        <div className="card" style={{ maxWidth: "520px" }}>
          <p style={{ fontWeight: 600, marginBottom: "1rem" }}>Storefront page</p>
          {!isOwner && <p style={{ color: "var(--color-text-muted)", fontSize: "0.85rem" }}>Only the co-op owner can edit this.</p>}
          {!activeCoop?.slug && (
            <div className="alert alert--info" style={{ marginBottom: "1rem" }}>
              Your storefront won&apos;t show up in the marketplace until you save a URL here.
            </div>
          )}
          <div className="form-group">
            <label>Shop logo</label>
            <div style={{ display: "flex", alignItems: "center", gap: "0.75rem", flexWrap: "wrap" }}>
              {activeCoop?.logoUrl && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={activeCoop.logoUrl} alt="Shop logo" style={{ width: "64px", height: "64px", objectFit: "cover", borderRadius: "10px", border: "1px solid var(--color-border)" }} />
              )}
              {isOwner && (
                <label className="btn btn--ghost btn--sm" style={{ cursor: "pointer", margin: 0 }}>
                  {logoBusy ? "Saving…" : activeCoop?.logoUrl ? "Change logo" : "+ Add logo"}
                  <input type="file" accept="image/jpeg,image/png,image/webp,image/gif" disabled={logoBusy} style={{ display: "none" }} onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) saveLogo(file);
                    e.target.value = "";
                  }} />
                </label>
              )}
              {isOwner && activeCoop?.logoUrl && (
                <button className="btn btn--ghost btn--sm" disabled={logoBusy} onClick={() => saveLogo(null)}>Remove</button>
              )}
            </div>
            <p style={{ fontSize: "0.75rem", color: "var(--color-text-muted)", marginTop: "0.3rem" }}>
              A square image works best. It shows on your shop and when its link is shared.
            </p>
          </div>
          <div className="form-group">
            <label>Storefront URL</label>
            <input type="text" disabled={!isOwner} value={slugDraft} onChange={(e) => setSlugDraft(e.target.value)} placeholder="your-coop-name" />
            <p style={{ fontSize: "0.75rem", color: "var(--color-text-muted)", marginTop: "0.3rem" }}>
              resilience.foundation/marketplace/{slugDraft || "your-coop-name"}
            </p>
          </div>
          <div className="form-group">
            <label>Tagline</label>
            <input type="text" disabled={!isOwner} value={taglineDraft} onChange={(e) => setTaglineDraft(e.target.value)} placeholder="One line about what you sell" />
          </div>
          {isOwner && (
            <button className="btn btn--primary" onClick={saveStorefront}>
              {storefrontSaved ? "Saved ✓" : "Save"}
            </button>
          )}
        </div>
      )}

      {tab === "finances" && coopId && (
        <FinancesPanel key={coopId} coopId={coopId} isOwner={isOwner} listings={listings.map((l) => ({ id: l.id, title: l.title }))} />
      )}

      {tab === "storefront" && activeCoop && coopId && (
        <ShipFromCard key={coopId} coopId={coopId} coopName={activeCoop.name} value={activeCoop} isOwner={isOwner}
          onSaved={(v) => setCoops((cs) => cs.map((c) => (c.id === coopId ? { ...c, ...v } : c)))} />
      )}

      {tab === "payouts" && (
        <div>
          <div className="card" style={{ marginBottom: "2rem" }}>
            <p style={{ fontWeight: 600, marginBottom: "0.5rem" }}>Stripe payouts</p>
            <p style={{ fontSize: "0.85rem", color: "var(--color-text-secondary)", marginBottom: "1rem" }}>
              Card processing is taken out of each online sale: 2.9% + 30¢ per checkout, including shipping.
              On a $30 order your co-op receives $28.83. In-person sales have no fee. Revenue splits are
              figured on item prices, before this fee.
            </p>
            {connect?.onboarded ? (
              <>
                <p style={{ color: "var(--color-teal-accent)", marginBottom: isOwner ? "0.75rem" : 0 }}>✓ Connected — this co-op can receive payment directly from sales.</p>
                {isOwner && <button className="btn btn--ghost btn--sm" onClick={handleConnectReplace}>Use a different Stripe account…</button>}
              </>
            ) : (
              <>
                <p style={{ color: "var(--color-text-secondary)", marginBottom: "1rem" }}>
                  Before any listing can go live, the co-op owner needs to set up a Stripe account to receive payouts.
                </p>
                {isOwner ? (
                  <button className="btn btn--primary" onClick={handleConnectOnboard}>Set up payouts with Stripe</button>
                ) : (
                  <p style={{ color: "var(--color-text-muted)", fontSize: "0.85rem" }}>Ask the co-op owner to set this up.</p>
                )}
              </>
            )}
          </div>

          <MyPayoutAccount onChange={() => coopId && refreshPayees(coopId)} />

          {coopId && (
            <PayeesPanel key={coopId} coopId={coopId} isOwner={isOwner} payees={payeeData.payees} labels={payeeData.labels}
              onChange={() => { refreshPayees(coopId); refreshAllocations(coopId, unpaidOnly); refreshListings(coopId); }} />
          )}

          <div className="card" style={{ marginBottom: "2rem" }}>
            <p style={{ fontWeight: 600, marginBottom: "1rem" }}>Totals by payee</p>
            {payResult && <div className={`alert ${payResult.ok ? "alert--info" : "alert--error"}`} style={{ marginBottom: "1rem" }}>{payResult.text}</div>}
            {labelTotals.length === 0 ? (
              <p style={{ color: "var(--color-text-muted)" }}>Nothing here yet.</p>
            ) : (
              <div style={{ overflowX: "auto" }}>
                <table className="ll-table" style={{ fontVariantNumeric: "tabular-nums" }}>
                  <thead>
                    <tr><th>Payee</th><th>Owed</th><th>Paid</th><th>Lifetime</th><th></th></tr>
                  </thead>
                  <tbody>
                    {labelTotals.map((t) => (
                      <tr key={t.key}>
                        <td>{t.label}{!t.matched && <> <span className="badge badge--gold">not matched</span></>}</td>
                        <td style={{ fontWeight: 700 }}>{dollars(t.owedCents)}</td>
                        <td>{dollars(t.paidCents)}</td>
                        <td>{dollars(t.lifetimeCents)}</td>
                        <td>
                          {(() => {
                            const payee = payeeData.payees.find((p) => p.id === t.key);
                            if (!payee || t.owedCents <= 0 || !isOwner) return null;
                            if (!payee.holderUser) return <span style={{ fontSize: "0.8rem", color: "var(--color-text-muted)" }}>no account holder</span>;
                            if (!payee.holderUser.stripePayoutsReady) return <span style={{ fontSize: "0.8rem", color: "var(--color-text-muted)" }}>{payee.holderUser.name || payee.holderUser.email} needs Stripe set up</span>;
                            return <button className="btn btn--secondary btn--sm" disabled={payingKey !== null} onClick={() => payPayee(t, payee.name)}>{payingKey === t.key ? "Paying…" : `Pay ${dollars(t.owedCents)}`}</button>;
                          })()}
                        </td>
                      </tr>
                    ))}
                    <tr style={{ fontWeight: 700 }}>
                      <td>All payees</td>
                      <td>{dollars(labelTotals.reduce((sum, t) => sum + t.owedCents, 0))}</td>
                      <td>{dollars(labelTotals.reduce((sum, t) => sum + t.paidCents, 0))}</td>
                      <td>{dollars(labelTotals.reduce((sum, t) => sum + t.lifetimeCents, 0))}</td>
                      <td></td>
                    </tr>
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div className="card">
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "1rem" }}>
              <p style={{ fontWeight: 600, margin: 0 }}>Revenue split ledger</p>
              <label style={{ display: "flex", alignItems: "center", gap: "0.4rem", fontSize: "0.8rem", margin: 0 }}>
                <input type="checkbox" checked={unpaidOnly} onChange={(e) => setUnpaidOnly(e.target.checked)} style={{ width: "auto" }} />
                Unpaid only
              </label>
            </div>
            <p style={{ fontSize: "0.8rem", color: "var(--color-text-muted)", marginBottom: "1rem" }}>
              What each sale owes internally — pay these out manually (cash, Venmo, etc.) and mark them paid here. This doesn&apos;t move any money by itself.
            </p>
            {allocations.length === 0 ? (
              <p style={{ color: "var(--color-text-muted)" }}>Nothing here yet.</p>
            ) : (
              <div style={{ overflowX: "auto" }}>
                <table className="ll-table">
                  <thead>
                    <tr>
                      <th>Date</th><th>Listing</th><th>Sale</th><th>Payee</th><th>Account holder</th><th>Amount</th><th>Paid</th>
                    </tr>
                  </thead>
                  <tbody>
                    {allocations.map((a) => (
                      <tr key={a.id}>
                        <td>{new Date(a.order.createdAt).toLocaleDateString()}</td>
                        <td>{a.order.listing.title}</td>
                        <td>
                          <span className={`badge badge--${a.order.channel === "MANUAL" ? "blue" : "muted"}`}>
                            {a.order.channel === "MANUAL" ? "In person" : "Online"}
                          </span>
                        </td>
                        <td>
                          {a.payee?.name ?? (a.isWorker ? <span className="badge badge--gold">Worker not named</span> : a.label)}
                          {a.isWorker && <div style={{ fontSize: "0.75rem", color: "var(--color-text-muted)" }}>made {a.workerUnits}</div>}
                        </td>
                        <td>{a.payee?.holderUser ? (a.payee.holderUser.name || a.payee.holderUser.email) : "—"}</td>
                        <td style={{ fontVariantNumeric: "tabular-nums" }}>{dollars(a.amountCents)}</td>
                        <td>
                          <button className="btn btn--ghost btn--sm" onClick={() => togglePaidOut(a)}>
                            {a.paidOut ? "✓ Paid" : "Mark paid"}
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
