// Minimal EasyPost REST client (no SDK, so nothing new to install on the Pi).
// The key is read per call so a missing key only breaks shipping, not the whole app.
const BASE = "https://api.easypost.com/v2";

export class EasyPostError extends Error {}

export async function easypost<T = Record<string, unknown>>(path: string, init?: { method?: string; body?: unknown }): Promise<T> {
  const key = process.env.EASYPOST_API_KEY;
  if (!key) throw new EasyPostError("Shipping isn't set up yet (EASYPOST_API_KEY is missing)");

  const res = await fetch(`${BASE}${path}`, {
    method: init?.method ?? (init?.body ? "POST" : "GET"),
    headers: {
      Authorization: `Basic ${Buffer.from(`${key}:`).toString("base64")}`,
      "Content-Type": "application/json",
    },
    body: init?.body ? JSON.stringify(init.body) : undefined,
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const message = (data as { error?: { message?: string } } | null)?.error?.message;
    throw new EasyPostError(`EasyPost: ${message || `request failed (${res.status})`}`);
  }
  return data as T;
}

export const isTestKey = () => (process.env.EASYPOST_API_KEY ?? "").startsWith("EZTK");
