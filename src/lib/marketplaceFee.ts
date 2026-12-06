// Platform cut on marketplace sales. Starts at 0 — change FEE_RATE whenever a
// real platform fee is decided; both checkout and the webhook call this same
// function so the charged amount and the recorded amount never disagree.
const FEE_RATE = 0; // e.g. 0.05 for a 5% platform fee

export function calculateApplicationFeeCents(amountTotalCents: number): number {
  return Math.round(amountTotalCents * FEE_RATE);
}
