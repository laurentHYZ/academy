import { randomBytes } from 'node:crypto';

export const BASE = process.env.PUBLIC_BASE_URL ?? 'https://academy.apps.blueocean.monster';

export const stripeEnabled = (): boolean => Boolean(process.env.STRIPE_SECRET_KEY);

export interface Checkout {
  url: string;
  sessionId: string;
  expiresAt: Date;
  mode: 'stripe' | 'demo';
}

const form = (params: Record<string, string | number | undefined>) => {
  const body = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined) body.append(k, String(v));
  return body;
};

/**
 * Stripe Checkout when STRIPE_SECRET_KEY is set. Otherwise a local demo page that
 * exercises the exact same fulfilment path, clearly labelled as a simulation —
 * this is what makes the demo runnable before the account exists.
 */
export async function createCheckout(input: {
  orderId: string;
  amountCents: number;
  label: string;
  email?: string | null;
  expiresAt: Date;
}): Promise<Checkout> {
  if (stripeEnabled()) {
    const res = await fetch('https://api.stripe.com/v1/checkout/sessions', {
      method: 'POST',
      headers: {
        authorization: `Bearer ${process.env.STRIPE_SECRET_KEY}`,
        'content-type': 'application/x-www-form-urlencoded',
      },
      body: form({
        mode: 'payment',
        'line_items[0][quantity]': 1,
        'line_items[0][price_data][currency]': 'eur',
        'line_items[0][price_data][unit_amount]': input.amountCents,
        'line_items[0][price_data][product_data][name]': input.label,
        'line_items[0][price_data][tax_behavior]': 'exclusive',
        customer_email: input.email ?? undefined,
        success_url: `${BASE}/paiement/retour?session_id={CHECKOUT_SESSION_ID}`,
        cancel_url: `${BASE}/formations?annule=1`,
        expires_at: Math.floor(input.expiresAt.getTime() / 1000),
        client_reference_id: input.orderId,
        'metadata[order_id]': input.orderId,
      }),
    });
    const json = (await res.json()) as { id?: string; url?: string; expires_at?: number; error?: { message?: string } };
    if (!res.ok || !json.url || !json.id) {
      throw Object.assign(new Error(`stripe: ${json.error?.message ?? res.status}`), { code: 'payment_provider_error' });
    }
    return {
      url: json.url,
      sessionId: json.id,
      expiresAt: new Date((json.expires_at ?? Math.floor(input.expiresAt.getTime() / 1000)) * 1000),
      mode: 'stripe',
    };
  }

  const token = randomBytes(18).toString('base64url');
  return {
    url: `${BASE}/paiement/${token}`,
    sessionId: `demo_${token}`,
    expiresAt: input.expiresAt,
    mode: 'demo',
  };
}

/** Constant-time-ish HMAC check of a Stripe-Signature header. */
export async function verifyStripeSignature(payload: string, header: string | null): Promise<boolean> {
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!secret) return false;
  if (!header) return false;
  const parts = Object.fromEntries(header.split(',').map((p) => p.split('=') as [string, string]));
  const timestamp = Number(parts.t);
  if (!timestamp || Math.abs(Date.now() / 1000 - timestamp) > 300) return false;

  const { createHmac } = await import('node:crypto');
  const expected = createHmac('sha256', secret).update(`${parts.t}.${payload}`).digest('hex');
  return expected === parts.v1;
}
