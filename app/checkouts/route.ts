import { pool } from '@/lib/pool';
import { q } from '@/lib/db';
import { handleOp } from '@/lib/api';
import { apiError } from '@/lib/errors';
import { createCheckout, stripeEnabled } from '@/lib/payments';
import { newId } from '@/lib/auth';
import { writeAudit } from '@/lib/fulfill';

export const dynamic = 'force-dynamic';

export function POST(request: Request) {
  return handleOp('create_checkout', request, async (ctx) => {
    const body = ctx.body as {
      hold_id: string;
      quote_id: string;
      payment_method?: 'card' | 'invoice';
      attendee_emails?: string[];
      consent_withdrawal_waiver?: boolean;
    };
    const paymentMethod = body.payment_method ?? 'card';

    const { rows: quoteRows } = await q<{
      id: string; owner_id: string; expires_at: Date; payload: { lines?: unknown[] };
      subtotal_cents: number; vat_cents: number; total_cents: number; catalog_version: string; order_id: string | null;
    }>(
      `SELECT q.*, (SELECT version FROM catalog_state WHERE id) AS current_version
         FROM quotes q WHERE q.id = $1`,
      [body.quote_id],
    );
    const quote = quoteRows[0];
    if (!quote) throw apiError('quote_stale', { reason: 'unknown_quote' });
    if (quote.owner_id !== ctx.actor.key) throw apiError('forbidden');
    if (new Date(quote.expires_at).getTime() < Date.now()) throw apiError('quote_stale', { reason: 'expired' });

    const catalogVersion = Number((quote as unknown as { current_version: string }).current_version);
    if (Number(quote.catalog_version) !== catalogVersion) throw apiError('quote_stale', { reason: 'price_changed' });
    if (quote.order_id) throw apiError('quote_stale', { reason: 'already_used' });

    const { rows: holdRows } = body.hold_id
      ? await q<{ id: string; cohort_id: string; seats: number; expires_at: Date; owner_id: string; order_id: string | null; course_id: string; title_fr: string }>(
          `SELECT h.id, h.cohort_id, h.seats, h.expires_at, h.owner_id, h.order_id,
                  c.course_id, co.title_fr
             FROM holds h
             JOIN cohorts c ON c.id = h.cohort_id
             JOIN courses co ON co.id = c.course_id
            WHERE h.id = $1`,
          [body.hold_id],
        )
      : { rows: [] as { id: string; cohort_id: string; seats: number; expires_at: Date; owner_id: string; order_id: string | null; course_id: string; title_fr: string }[] };

    const lines = (quote.payload?.lines ?? []) as {
      product_type: string; ref_id: string; label: string; seats: number; unit_price_cents: number; vat_rate: number; vat_cents: number; subtotal_cents: number;
    }[];
    const needsCapacity = lines.some((l) => l.product_type !== 'playbook');

    const hold = holdRows[0];
    if (needsCapacity) {
      if (!hold) throw apiError('hold_expired', { reason: 'unknown_hold' });
      if (hold.owner_id !== ctx.actor.key) throw apiError('forbidden');
      if (new Date(hold.expires_at).getTime() < Date.now()) throw apiError('hold_expired');
      if (hold.order_id) throw apiError('hold_expired', { reason: 'already_converted' });
    }
    const needsConsent = lines.some((l) => l.product_type === 'playbook');
    if (needsConsent && body.consent_withdrawal_waiver !== true) {
      throw apiError('consent_required');
    }

    let orgId: string | null = null;
    let approverEmail: string | null = null;
    if (paymentMethod === 'invoice') {
      orgId = ctx.actor.orgId;
      if (!orgId) throw apiError('org_approval_pending', { reason: 'no_organisation' });
      const { rows } = await q<{ email: string }>(
        `SELECT u.email FROM organizations o JOIN users u ON u.id = o.admin_user_id WHERE o.id = $1`,
        [orgId],
      );
      approverEmail = rows[0]?.email ?? null;
    }

    if (ctx.dryRun) {
      return {
        body: {
          order_id: null,
          status: paymentMethod === 'invoice' ? 'pending_approval' : 'draft',
          total_cents: quote.total_cents,
          approver_email: approverEmail,
        },
      };
    }

    const orderId = newId('ord');
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(
        `INSERT INTO orders (id, buyer_user_id, organization_id, status, payment_method, quote_id,
                             subtotal_cents, vat_cents, total_cents, vat_note, currency)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 'EUR')`,
        [
          orderId,
          ctx.actor.userId,
          orgId,
          paymentMethod === 'invoice' ? 'pending_approval' : 'draft',
          paymentMethod,
          quote.id,
          quote.subtotal_cents,
          quote.vat_cents,
          quote.total_cents,
          'TVA non applicable, art. 261-4-4° CGI',
        ],
      );

      for (const line of lines) {
        await client.query(
          `INSERT INTO order_lines (id, order_id, product_type, ref_id, label, seats,
                                    unit_price_cents, subtotal_cents, vat_rate, vat_cents)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
          [
            newId('lin'), orderId, line.product_type, line.ref_id, line.label, line.seats,
            line.unit_price_cents, line.subtotal_cents, line.vat_rate ?? 0, line.vat_cents ?? 0,
          ],
        );
      }

      const emails = (body.attendee_emails ?? []).map((e) => e.trim().toLowerCase()).filter(Boolean);
      for (const email of emails) {
        await client.query(
          `INSERT INTO order_attendee (order_id, email) VALUES ($1, $2) ON CONFLICT DO NOTHING`,
          [orderId, email],
        );
      }

      if (needsConsent) {
        await client.query(
          `INSERT INTO consents (id, user_id, kind, order_id, ip) VALUES ($1, $2, 'withdrawal_waiver', $3, $4)`,
          [newId('cns'), ctx.actor.userId, orderId, ctx.ip],
        );
      }

      await client.query('UPDATE quotes SET order_id = $2 WHERE id = $1', [quote.id, orderId]);
      if (hold) await client.query('UPDATE holds SET order_id = $2 WHERE id = $1', [hold.id, orderId]);
      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      throw err;
    } finally {
      client.release();
    }

    if (paymentMethod === 'invoice') {
      await writeAudit({ actor: ctx.actor, action: 'order.pending_approval', targetType: 'order', targetId: orderId, ip: ctx.ip });
      return {
        status: 201,
        body: {
          order_id: orderId,
          status: 'pending_approval',
          total_cents: quote.total_cents,
          approver_email: approverEmail,
          _links: { status: `/enrollments/${orderId}` },
        },
      };
    }

    let checkout;
    try {
      checkout = await createCheckout({
        orderId,
        amountCents: quote.total_cents,
        label: lines.map((l) => l.label).join(' + '),
        email: ctx.actor.label.includes('@') ? ctx.actor.label : null,
        expiresAt: new Date(
          Math.min(hold ? new Date(hold.expires_at).getTime() : Date.now() + 20 * 60_000, Date.now() + 20 * 60_000),
        ),
      });
    } catch (err) {
      await q(`UPDATE orders SET status = 'cancelled' WHERE id = $1`, [orderId]);
      throw err;
    }

    await q('UPDATE orders SET stripe_session_id = $2 WHERE id = $1', [orderId, checkout.sessionId]);

    return {
      status: 201,
      body: {
        order_id: orderId,
        status: 'draft',
        checkout_url: checkout.url,
        checkout_mode: checkout.mode,
        expires_at: checkout.expiresAt,
        total_cents: quote.total_cents,
        enrollment_id: null,
        _links: { status: `/enrollments/${orderId}`, spec: '/openapi.json' },
      },
    };
  });
}
