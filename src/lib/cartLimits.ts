// Shared by the cart UI and checkout. Stripe metadata allows 50 keys and 500
// characters per value; each cart line uses up to two keys.
export const MAX_CART_LINES = 20;
export const MAX_LINE_QTY = 20;
export const MAX_NOTE_CHARS = 400;

// Flat rate per co-op order when anything physical is mailed. Local pickup is free.
export const SHIPPING_CENTS = 500;
