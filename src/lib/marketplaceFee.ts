// The co-op covers card processing. Stripe's US online rate is 2.9% + 30¢ per
// payment; it comes out of the co-op's transfer as the application fee, and the
// platform pays Stripe from it. Calculated once per checkout, on everything the
// buyer pays (items + shipping). No platform cut on top.
const CARD_RATE = 0.029;
const CARD_FIXED_CENTS = 30;

export function calculateApplicationFeeCents(chargedCents: number): number {
  return Math.min(chargedCents, Math.round(chargedCents * CARD_RATE) + CARD_FIXED_CENTS);
}
