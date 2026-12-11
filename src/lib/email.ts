import { Resend } from "resend";

const FROM = "resilience.foundation <hello@resilience.foundation>";
const SITE = "https://resilience.foundation";

export type OrderEmailItem = { title: string; quantity: number; amountTotalCents: number; note: string | null; noSplit?: boolean };

function money(cents: number) {
  return `$${(cents / 100).toFixed(2)}`;
}

function esc(text: string) {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

export type OrderEmailDelivery = { shippingAddress: string | null; shippingCents: number; pickup: boolean };

function itemList(items: OrderEmailItem[], shippingCents: number) {
  const rows = items.map((i) => `
          <p style="color:#374151;line-height:1.6;margin:0 0 0.75rem;">
            ${i.quantity} &times; <strong>${esc(i.title)}</strong> — ${money(i.amountTotalCents)}
            ${i.note ? `<br/><span style="color:#6B7280;">Note: ${esc(i.note)}</span>` : ""}
          </p>`).join("");
  const total = items.reduce((sum, i) => sum + i.amountTotalCents, shippingCents);
  const shipping = shippingCents ? `<p style="color:#374151;margin:0 0 0.75rem;">Shipping — ${money(shippingCents)}</p>` : "";
  return `${rows}
          ${shipping}
          <p style="color:#374151;margin:0 0 1rem;"><strong>Total ${money(total)}</strong></p>`;
}

function delivery({ shippingAddress: address, pickup }: OrderEmailDelivery) {
  if (pickup) return `<p style="color:#374151;line-height:1.6;margin:0 0 1rem;"><strong>Local pickup</strong> — no shipping.</p>`;
  if (!address) return "";
  return `<p style="color:#374151;line-height:1.6;margin:0 0 1rem;">Ship to:<br/>${esc(address).replace(/\n/g, "<br/>")}</p>`;
}

export async function sendOrderConfirmation(
  buyerEmail: string,
  buyerName: string,
  coopName: string,
  items: OrderEmailItem[],
  fulfillment: OrderEmailDelivery
) {
  const resend = new Resend(process.env.RESEND_API_KEY);

  await resend.emails.send({
    from: FROM,
    to: buyerEmail,
    subject: `Your order from ${coopName}`,
    html: `
      <div style="font-family:sans-serif;max-width:560px;margin:0 auto;color:#1C2B3A;">
        <div style="background:#163044;padding:2rem;border-radius:8px 8px 0 0;text-align:center;">
          <h1 style="color:#F4F1E8;font-size:1.5rem;margin:0;">
            resilience<span style="color:#E8C84A;">.</span>foundation
          </h1>
          <p style="color:#9AB0C8;font-size:0.9rem;margin:0.5rem 0 0;">Co-op Marketplace</p>
        </div>
        <div style="background:#ffffff;padding:2rem;border-radius:0 0 8px 8px;border:1px solid #e5e7eb;">
          <p style="font-size:1rem;margin:0 0 1rem;">Hi ${esc(buyerName || "there")},</p>
          <p style="color:#374151;line-height:1.6;margin:0 0 1rem;">
            Thanks for your order from <strong>${esc(coopName)}</strong>:
          </p>
          ${itemList(items, fulfillment.shippingCents)}
          ${delivery(fulfillment)}
          <p style="color:#374151;line-height:1.6;margin:0 0 1rem;">
            ${esc(coopName)} will be in touch ${fulfillment.pickup ? "to arrange pickup" : "about fulfillment"}.
          </p>
          <hr style="border:none;border-top:1px solid #e5e7eb;margin:1.5rem 0;"/>
          <p style="color:#9CA3AF;font-size:0.75rem;margin:0;">
            resilience.foundation — a project of
            <a href="https://thefledge.com" style="color:#9CA3AF;">The Fledge</a>
            · 1300 Eureka Street, Lansing, MI
          </p>
        </div>
      </div>
    `,
  });
}

export async function sendNewOrderNotification(
  coopEmail: string,
  buyer: { name: string; email: string },
  items: OrderEmailItem[],
  fulfillment: OrderEmailDelivery
) {
  const resend = new Resend(process.env.RESEND_API_KEY);
  const unsplit = items.filter((i) => i.noSplit).map((i) => esc(i.title));
  const warning = unsplit.length
    ? `<p style="color:#9A3412;background:#FFF7ED;padding:0.75rem;border-radius:6px;margin:0 0 1rem;">No revenue split is set for: ${unsplit.join(", ")}. Nothing was added to the payout ledger for it.</p>`
    : "";

  await resend.emails.send({
    from: FROM,
    to: coopEmail,
    subject: `New order: ${items[0].title}${items.length > 1 ? ` + ${items.length - 1} more` : ""}`,
    html: `
      <div style="font-family:sans-serif;max-width:560px;margin:0 auto;color:#1C2B3A;">
        <div style="background:#163044;padding:2rem;border-radius:8px 8px 0 0;text-align:center;">
          <h1 style="color:#F4F1E8;font-size:1.5rem;margin:0;">
            resilience<span style="color:#E8C84A;">.</span>foundation
          </h1>
          <p style="color:#9AB0C8;font-size:0.9rem;margin:0.5rem 0 0;">New marketplace order</p>
        </div>
        <div style="background:#ffffff;padding:2rem;border-radius:0 0 8px 8px;border:1px solid #e5e7eb;">
          ${itemList(items, fulfillment.shippingCents)}
          ${delivery(fulfillment)}
          ${warning}
          <p style="color:#374151;line-height:1.6;margin:0 0 1rem;">
            Buyer: ${esc(buyer.name)} (${esc(buyer.email)})
          </p>
        </div>
      </div>
    `,
  });
}

export async function sendTrackingNotification(
  buyerEmail: string,
  buyerName: string,
  coopName: string,
  titles: string[],
  shipment: { carrier: string | null; service: string | null; trackingNumber: string; trackingUrl: string | null }
) {
  const resend = new Resend(process.env.RESEND_API_KEY);
  const link = shipment.trackingUrl
    ? `<p style="margin:0 0 1rem;"><a href="${esc(shipment.trackingUrl)}" style="background:#163044;color:#F4F1E8;padding:0.75rem 1.25rem;border-radius:6px;text-decoration:none;display:inline-block;">Track your package</a></p>`
    : "";

  await resend.emails.send({
    from: FROM,
    to: buyerEmail,
    subject: `Your order from ${coopName} is on its way`,
    html: `
      <div style="font-family:sans-serif;max-width:560px;margin:0 auto;color:#1C2B3A;">
        <div style="background:#163044;padding:2rem;border-radius:8px 8px 0 0;text-align:center;">
          <h1 style="color:#F4F1E8;font-size:1.5rem;margin:0;">
            resilience<span style="color:#E8C84A;">.</span>foundation
          </h1>
          <p style="color:#9AB0C8;font-size:0.9rem;margin:0.5rem 0 0;">Co-op Marketplace</p>
        </div>
        <div style="background:#ffffff;padding:2rem;border-radius:0 0 8px 8px;border:1px solid #e5e7eb;">
          <p style="font-size:1rem;margin:0 0 1rem;">Hi ${esc(buyerName || "there")},</p>
          <p style="color:#374151;line-height:1.6;margin:0 0 1rem;">
            Your order from <strong>${esc(coopName)}</strong> has shipped: ${titles.map(esc).join(", ")}.
          </p>
          <p style="color:#374151;line-height:1.6;margin:0 0 1rem;">
            ${esc([shipment.carrier, shipment.service].filter(Boolean).join(" "))}<br/>
            Tracking number: <strong>${esc(shipment.trackingNumber)}</strong>
          </p>
          ${link}
          <hr style="border:none;border-top:1px solid #e5e7eb;margin:1.5rem 0;"/>
          <p style="color:#9CA3AF;font-size:0.75rem;margin:0;">
            resilience.foundation — a project of
            <a href="https://thefledge.com" style="color:#9CA3AF;">The Fledge</a>
          </p>
        </div>
      </div>
    `,
  });
}

export async function sendInvite(email: string) {
  const resend = new Resend(process.env.RESEND_API_KEY);
  const registerUrl = `${SITE}/register?email=${encodeURIComponent(email)}`;

  await resend.emails.send({
    from: FROM,
    to: email,
    subject: "You're invited to build your co-op on resilience.foundation",
    html: `
      <div style="font-family:sans-serif;max-width:560px;margin:0 auto;color:#1C2B3A;">
        <div style="background:#163044;padding:2rem;border-radius:8px 8px 0 0;text-align:center;">
          <h1 style="color:#F4F1E8;font-size:1.5rem;margin:0;">
            resilience<span style="color:#E8C84A;">.</span>foundation
          </h1>
          <p style="color:#9AB0C8;font-size:0.9rem;margin:0.5rem 0 0;">Own What You Build</p>
        </div>
        <div style="background:#ffffff;padding:2rem;border-radius:0 0 8px 8px;border:1px solid #e5e7eb;">
          <p style="font-size:1rem;margin:0 0 1rem;">Hi there,</p>
          <p style="color:#374151;line-height:1.6;margin:0 0 1rem;">
            Someone tried to sign in to resilience.foundation with this email address, but we don't have an account for you yet.
          </p>
          <p style="color:#374151;line-height:1.6;margin:0 0 1.5rem;">
            resilience.foundation helps worker-owned co-ops build their full business plan — from governance and financials
            to ecosystem maps and pitch documents — through a guided handbook wizard.
          </p>
          <div style="text-align:center;margin:2rem 0;">
            <a href="${registerUrl}"
               style="background:#E8C84A;color:#1C2B3A;padding:0.75rem 2rem;border-radius:6px;
                      text-decoration:none;font-weight:700;font-size:1rem;display:inline-block;">
              Create your free account →
            </a>
          </div>
          <p style="color:#6B7280;font-size:0.85rem;line-height:1.5;margin:0 0 1rem;">
            Your email address (${email}) will be pre-filled when you follow the link above.
          </p>
          <hr style="border:none;border-top:1px solid #e5e7eb;margin:1.5rem 0;"/>
          <p style="color:#9CA3AF;font-size:0.75rem;margin:0;">
            resilience.foundation — a project of
            <a href="https://thefledge.com" style="color:#9CA3AF;">The Fledge</a>
            · 1300 Eureka Street, Lansing, MI
          </p>
        </div>
      </div>
    `,
  });
}
