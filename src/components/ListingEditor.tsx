"use client";

import { useState } from "react";

type ListingType = "PHYSICAL" | "DIGITAL" | "SERVICE";
export type EditableListing = {
  id: string; title: string; description: string | null; type: ListingType;
  priceCents: number; images: string[]; inventory: number | null; deliveryInstructions: string | null; weightOz: number | null;
};

// Edits an existing listing. Nothing changes until Save, photos included. The
// listing's web address stays the same so shared links keep working.
export default function ListingEditor({ listing, coopId, onDone, onCancel }: {
  listing: EditableListing; coopId: string; onDone: () => void; onCancel: () => void;
}) {
  const [title, setTitle] = useState(listing.title);
  const [description, setDescription] = useState(listing.description ?? "");
  const [type, setType] = useState(listing.type);
  const [price, setPrice] = useState((listing.priceCents / 100).toFixed(2));
  const [inventory, setInventory] = useState(listing.inventory?.toString() ?? "");
  const [weight, setWeight] = useState(listing.weightOz?.toString() ?? "");
  const [delivery, setDelivery] = useState(listing.deliveryInstructions ?? "");
  const [images, setImages] = useState(listing.images);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  // index = the photo to replace, or null to add another
  async function upload(file: File, index: number | null) {
    setBusy(true);
    setError("");
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("coopId", coopId);
      const res = await fetch("/api/marketplace/upload", { method: "POST", body: fd });
      const data = await res.json();
      if (!res.ok) return setError(data.error || "Upload failed");
      setImages((list) => (index === null ? [...list, data.url] : list.map((src, i) => (i === index ? data.url : src))));
    } catch {
      setError("Upload failed");
    } finally {
      setBusy(false);
    }
  }

  async function save() {
    setError("");
    const priceCents = Math.round(Number(price) * 100);
    if (!title.trim()) return setError("Title is required");
    if (!Number.isFinite(priceCents) || priceCents <= 0) return setError("Enter a valid price");

    setBusy(true);
    try {
      const res = await fetch(`/api/marketplace/listings/${listing.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title, description, type, priceCents, images,
          inventory: type === "PHYSICAL" && inventory !== "" ? Number(inventory) : null,
          deliveryInstructions: delivery,
          weightOz: type === "PHYSICAL" && weight !== "" ? Number(weight) : null,
        }),
      });
      if (!res.ok) return setError((await res.json()).error || "Could not save");
      onDone();
    } catch {
      setError("Could not save");
    } finally {
      setBusy(false);
    }
  }

  const filePicker = (label: string, index: number | null) => (
    <label className="btn btn--ghost btn--sm" style={{ cursor: "pointer", margin: 0 }}>
      {label}
      <input type="file" accept="image/jpeg,image/png,image/webp,image/gif" disabled={busy} style={{ display: "none" }}
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) upload(file, index);
          e.target.value = "";
        }} />
    </label>
  );

  return (
    <div>
      <p style={{ fontWeight: 600, marginBottom: "1rem" }}>Edit listing</p>
      {error && <div className="alert alert--error" style={{ marginBottom: "1rem" }}>{error}</div>}
      <div className="form-group">
        <label>Title</label>
        <input type="text" value={title} onChange={(e) => setTitle(e.target.value)} />
      </div>
      <div className="form-group">
        <label>Description</label>
        <textarea rows={5} value={description} onChange={(e) => setDescription(e.target.value)} />
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "1rem" }}>
        <div className="form-group">
          <label>Type</label>
          <select value={type} onChange={(e) => setType(e.target.value as ListingType)}>
            <option value="PHYSICAL">Physical good</option>
            <option value="DIGITAL">Digital</option>
            <option value="SERVICE">Service</option>
          </select>
        </div>
        <div className="form-group">
          <label>Price (USD)</label>
          <input type="text" inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} />
        </div>
      </div>
      {type === "PHYSICAL" ? (
        <div className="form-group">
          <label>Inventory (leave blank if untracked)</label>
          <input type="text" inputMode="numeric" value={inventory} onChange={(e) => setInventory(e.target.value.replace(/\D/g, ""))} />
        </div>
      ) : (
        <div className="form-group">
          <label>Delivery instructions</label>
          <textarea value={delivery} onChange={(e) => setDelivery(e.target.value)} />
        </div>
      )}
      {type === "PHYSICAL" && (
        <div className="form-group">
          <label>Weight in ounces (for shipping labels)</label>
          <input type="text" inputMode="decimal" value={weight} onChange={(e) => setWeight(e.target.value.replace(/[^\d.]/g, ""))} placeholder="e.g. 4" />
        </div>
      )}
      <div className="form-group">
        <label>Photos (the first one is the main photo)</label>
        <div style={{ display: "flex", gap: "1rem", flexWrap: "wrap", alignItems: "flex-end" }}>
          {images.map((src, i) => (
            <div key={src} style={{ display: "flex", flexDirection: "column", gap: "0.3rem", alignItems: "center" }}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={src} alt="" style={{ width: "96px", height: "96px", objectFit: "cover", borderRadius: "6px", border: "1px solid var(--color-border)" }} />
              {filePicker("Replace", i)}
              <button className="btn btn--ghost btn--sm" disabled={busy} onClick={() => setImages((list) => list.filter((_, j) => j !== i))}>Remove</button>
            </div>
          ))}
          {filePicker("+ Photo", null)}
        </div>
      </div>
      <div style={{ display: "flex", gap: "0.5rem" }}>
        <button className="btn btn--primary" disabled={busy} onClick={save}>{busy ? "Working…" : "Save changes"}</button>
        <button className="btn btn--ghost" disabled={busy} onClick={onCancel}>Cancel</button>
      </div>
    </div>
  );
}
