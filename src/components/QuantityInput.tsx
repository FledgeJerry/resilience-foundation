"use client";

import { useState } from "react";

// A plain box that takes a number, with the number keypad on phones. It may be
// empty while someone is typing; leaving it empty keeps the previous quantity.
export default function QuantityInput({ value, max, onChange }: { value: number; max: number; onChange: (n: number) => void }) {
  const [draft, setDraft] = useState<string | null>(null);

  return (
    <input
      type="text" inputMode="numeric" pattern="[0-9]*" aria-label="Quantity"
      value={draft ?? String(value)}
      style={{ width: "80px", textAlign: "center" }}
      onFocus={(e) => e.target.select()}
      onBlur={() => setDraft(null)}
      onChange={(e) => {
        const digits = e.target.value.replace(/\D/g, "");
        const n = Math.min(max, Number(digits));
        setDraft(n >= 1 ? String(n) : digits && "");
        if (n >= 1) onChange(n);
      }}
    />
  );
}
