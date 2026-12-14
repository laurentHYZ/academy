import { pool } from '@/lib/pool';
import { q } from '@/lib/db';
import { handleOp } from '@/lib/api';
import { apiError } from '@/lib/errors';
import { newId } from '@/lib/auth';
import { priceQuote } from '@/lib/pricing';
import { createCheckout } from '@/lib/payments';

export const dynamic = 'force-dynamic';

export function POST(request: Request, { params }: { params: Promise<{ slot_id: string }> }) {
  return handleOp('book_call', request, async (ctx) => {
    const { slot_id } = await params;
    const body = ctx.body as { attendee_email: string; quote_id?: string };

    const quote = await priceQuote({ product_type: 'call', ref_id: slot_id });

    if (ctx.dryRun) {
      return {
        body: {
          booking: { slot_id, starts_at: null, meeting_url: null },
          total_cents: quote.total_cents,
        },
      };
    }

    const client = await pool.connect();
    try {
      await client.query('BEGIN');

      // Reserve the slot for 20 minutes; a stale hold releases itself by clock.
      const { rows: slot } = await client.query<{ id: string; starts_at: Date; meeting_url: string | null }>(
        `UPDATE call_slots
            SET status = 'held', held_until = now() + interval '20 minutes'
          WHERE id = $1
            AND (status = 'open' OR (status = 'held' AND held_until < now()))
          RETURNING id, starts_at, meeting_url`,
        [slot_id],
      );
      if (slot.length === 0) throw apiError('seat_taken', { reason: 'slot_unavailable' });

      const quoteRow = await client.query<{ id: string; expires_at: Date }>(
        'SELECT * FROM create_quote($1, $2, $3, $4, $5, $6)',
        [
          ctx.actor.type,
          ctx.actor.key,
          JSON.stringify({ input: { product_type: 'call', ref_id: slot_id }, lines: quote.lines }),
          quote.subtotal_cents,
          0,
          quote.total_cents,
        ],
      );

      const orderId = newId('ord');
      await client.query(
        `INSERT INTO orders (id, buyer_user_id, status, payment_method, quote_id, subtotal_cents,
                             vat_cents, total_cents, vat_note, currency)
         VALUES ($1, $2, 'draft', 'card', $3, $4, 0, $5, $6, 'EUR')`,
        [orderId, ctx.actor.userId, quoteRow.rows[0].id, quote.subtotal_cents, quote.total_cents, quote.vat_note],
      );
      await client.query(
        `INSERT INTO order_lines (id, order_id, product_type, ref_id, label, seats,
                                  unit_price_cents, subtotal_cents, vat_rate, vat_cents)
         VALUES ($1, $2, 'call', $3, $4, 1, $5, $6, 0, 0)`,
        [newId('lin'), orderId, slot_id, quote.lines[0].label, quote.total_cents, quote.total_cents],
      );
      await client.query(
        `INSERT INTO order_attendee (order_id, email) VALUES ($1, $2) ON CONFLICT DO NOTHING`,
        [orderId, body.attendee_email.toLowerCase()],
      );
      await client.query('UPDATE quotes SET order_id = $2 WHERE id = $1', [quoteRow.rows[0].id, orderId]);
      await client.query('COMMIT');

      const checkout = await createCheckout({
        orderId,
        amountCents: quote.total_cents,
        label: quote.lines[0].label,
        email: body.attendee_email,
        expiresAt: new Date(Date.now() + 20 * 60_000),
      });
      await q('UPDATE orders SET stripe_session_id = $2 WHERE id = $1', [orderId, checkout.sessionId]);

      return {
        status: 201,
        body: {
          booking: {
            id: orderId,
            slot_id,
            starts_at: slot[0].starts_at,
            meeting_url: slot[0].meeting_url,
            attendee_email: body.attendee_email,
            status: 'held',
            hold_expires_at: new Date(Date.now() + 20 * 60_000).toISOString(),
          },
          order_id: orderId,
          checkout_url: checkout.url,
          checkout_mode: checkout.mode,
          total_cents: quote.total_cents,
          _links: { status: `/enrollments/${orderId}`, slots: '/call-slots' },
        },
      };
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      await q(`UPDATE call_slots SET status = 'open', held_until = NULL WHERE id = $1 AND status = 'held'`, [slot_id]).catch(() => {});
      throw err;
    } finally {
      client.release();
    }
  });
}
