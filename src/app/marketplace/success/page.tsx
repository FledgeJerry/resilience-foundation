import Link from "next/link";
import ClearPaidCart from "@/components/ClearPaidCart";

export default function MarketplaceSuccessPage() {
  return (
    <main style={{ minHeight: "60vh", display: "flex", alignItems: "center", justifyContent: "center", padding: "3rem 1.5rem" }}>
      <ClearPaidCart />
      <div style={{ maxWidth: 540, textAlign: "center" }}>
        <div style={{ fontSize: "3rem", marginBottom: "1rem" }}>🎉</div>
        <h1 style={{ marginBottom: "1rem" }}>Thank you!</h1>
        <p style={{ color: "var(--color-text-secondary)", lineHeight: 1.8, marginBottom: "2rem" }}>
          Your order went through. You&apos;ll get a confirmation email shortly, and the co-op will be in touch about fulfillment.
        </p>
        <Link href="/marketplace" className="btn btn--primary">Back to the marketplace</Link>
      </div>
    </main>
  );
}
