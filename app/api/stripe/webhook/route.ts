import { pool } from '@/lib/pool';
import { markOrderPaid } from '@/lib/fulfill';
import { verifyStripeSignature } from '@/lib/payments';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  const payload = await request.text();
  const signature = request.headers.get('stripe-signature');

  if (!(await verifyStripeSignature(payload, signature))) {
    return Response.json({ error: 'invalid_signature' }, { status: 400 });
  }

  let event: { id?: string; type?: string; data?: { object?: Record<string, unknown> } };
  try {
    event = JSON.parse(payload);
  } catch {
    return Response.json({ error: 'invalid_json' }, { status: 400 });
  }
  if (!event.id || !event.type) return Response.json({ error: 'invalid_event' }, { status: 400 });

  // Dedupe before any side effect: Stripe retries, and a retried completion must
  // not create a second set of seats.
  const { rowCount } = await pool.query(
    `INSERT INTO webhook_events (id, type, payload) VALUES ($1, $2, $3) ON CONFLICT (id) DO NOTHING`,
    [event.id, event.type, JSON.stringify(event)],
  );
  if (rowCount === 0) return Response.json({ received: true, duplicate: true });

  const object = event.data?.object ?? {};
  const orderId = (object.metadata as Record<string, string> | undefined)?.order_id
    ?? (object.client_reference_id as string | undefined)
    ?? null;

  try {
    if (event.type === 'checkout.session.completed' && orderId) {
      const paid = object.payment_status === 'paid' || object.status === 'complete';
      if (paid) await markOrderPaid(orderId);
    }
    if (event.type === 'checkout.session.expired' && orderId) {
      await pool.query(`UPDATE orders SET status = 'cancelled' WHERE id = $1 AND status = 'draft'`, [orderId]);
      await pool.query(`DELETE FROM holds WHERE order_id = $1`, [orderId]);
    }
    await pool.query('UPDATE webhook_events SET processed_at = now() WHERE id = $1', [event.id]);
  } catch (err) {
    await pool.query('UPDATE webhook_events SET error = $2 WHERE id = $1', [event.id, (err as Error).message]);
    return Response.json({ received: true, error: 'processing_failed' }, { status: 500 });
  }

  return Response.json({ received: true });
}
