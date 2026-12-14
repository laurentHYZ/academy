import { q } from '@/lib/db';
import { markOrderPaid, sweepHolds } from '@/lib/fulfill';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  const expected = process.env.CRON_TOKEN;
  const given = request.headers.get('x-cron-token');
  if (expected && given !== expected) {
    return Response.json({ error: 'forbidden' }, { status: 403 });
  }

  const swept = await sweepHolds();

  // Expired 1:1 holds go back on the market; booked slots are untouched.
  const { rowCount: releasedSlots } = await q(
    `UPDATE call_slots SET status = 'open', held_until = NULL
      WHERE status = 'held' AND held_until IS NOT NULL AND held_until < now()`,
  );

  // Invoice orders that an organisation never approved within 14 days are closed.
  const { rows: stale } = await q<{ id: string }>(
    `UPDATE orders SET status = 'cancelled'
      WHERE status = 'pending_approval' AND created_at < now() - interval '14 days'
      RETURNING id`,
  );

  // Safety net for the demo provider: a completed demo session that never got a
  // webhook still gets fulfilled, so the demo cannot strand a paid-looking order.
  const { rows: orphaned } = await q<{ id: string; stripe_session_id: string }>(
    `SELECT id, stripe_session_id FROM orders
      WHERE status = 'draft' AND stripe_session_id LIKE 'demo_%'
        AND created_at < now() - interval '2 minutes'`,
  );
  for (const order of orphaned) {
    await markOrderPaid(order.id).catch(() => {});
  }

  return Response.json({
    swept_holds: swept,
    released_slots: releasedSlots ?? 0,
    cancelled_orders: stale.length,
    demo_orphans: orphaned.length,
  });
}
