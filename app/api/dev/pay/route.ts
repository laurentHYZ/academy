import { q } from '@/lib/db';
import { markOrderPaid } from '@/lib/fulfill';
import { stripeEnabled } from '@/lib/payments';

export const dynamic = 'force-dynamic';

/**
 * Demo payment provider. Only exists when Stripe is not configured, and it runs the
 * same markOrderPaid path as the webhook — so the demo proves fulfilment, not a mock.
 */
export async function POST(request: Request) {
  if (stripeEnabled()) return Response.json({ error: 'demo_disabled' }, { status: 404 });

  const url = new URL(request.url);
  const token = url.searchParams.get('token');
  if (!token) return Response.json({ error: 'missing_token' }, { status: 400 });

  const { rows } = await q<{ id: string; status: string; total_cents: number }>(
    `SELECT id, status, total_cents FROM orders WHERE stripe_session_id = $1`,
    [`demo_${token}`],
  );
  const order = rows[0];
  if (!order) return Response.json({ error: 'unknown_session' }, { status: 404 });

  const result = await markOrderPaid(order.id);
  return Response.json({ paid: true, order_id: order.id, already_paid: result.alreadyPaid });
}
