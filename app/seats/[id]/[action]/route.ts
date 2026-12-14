import { createHash, randomBytes } from 'node:crypto';
import { pool } from '@/lib/pool';
import { q } from '@/lib/db';
import { handleOp } from '@/lib/api';
import { apiError } from '@/lib/errors';
import { newId } from '@/lib/auth';
import { sendEmail, templates } from '@/lib/email';
import { BASE } from '@/lib/payments';

export const dynamic = 'force-dynamic';

const claimHash = (raw: string) => createHash('sha256').update(raw).digest('hex');

export function POST(request: Request, { params }: { params: Promise<{ id: string; action: string }> }) {
  return handleOp('cancel_or_transfer_seat', request, async (ctx) => {
    const { id, action } = await params;
    if (action !== 'cancel' && action !== 'transfer') throw apiError('invalid_body', { issues: ['action must be cancel or transfer'] });

    const body = ctx.body as { to_email?: string; reason?: string };
    if (action === 'transfer' && !body.to_email) {
      throw apiError('invalid_body', { issues: ['to_email is required for transfer'] });
    }
    const toEmail = body.to_email?.trim().toLowerCase() ?? null;

    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const { rows } = await client.query<{
        id: string; status: string; attendee_email: string | null; order_id: string; cohort_id: string;
        buyer_user_id: string | null; organization_id: string | null; order_status: string;
        unit_price_cents: number; course_title: string;
      }>(
        `SELECT s.id, s.status, s.attendee_email, s.order_id, s.cohort_id,
                o.buyer_user_id, o.organization_id, o.status AS order_status,
                COALESCE((SELECT max(unit_price_cents) FROM order_lines WHERE order_id = s.order_id AND product_type IN ('cohort','company_block')), 0)::int AS unit_price_cents,
                (SELECT title_fr FROM courses c JOIN cohorts co ON co.course_id = c.id WHERE co.id = s.cohort_id) AS course_title
           FROM seats s JOIN orders o ON o.id = s.order_id
          WHERE s.id = $1
          FOR UPDATE OF s`,
        [id],
      );
      const seat = rows[0];
      if (!seat) throw apiError('not_found');
      if (seat.status === 'cancelled') throw apiError('seat_taken', { reason: 'already_cancelled' });

      if (action === 'cancel') {
        await client.query(`UPDATE seats SET status = 'cancelled' WHERE id = $1`, [id]);
        await client.query(`UPDATE enrollments SET access_status = 'revoked' WHERE seat_id = $1`, [id]);
        if (seat.order_status === 'paid' && seat.unit_price_cents > 0) {
          await client.query(
            `INSERT INTO credit_notes (id, order_id, amount_cents, reason) VALUES ($1, $2, $3, $4)`,
            [newId('cn'), seat.order_id, seat.unit_price_cents, (body.reason ?? 'seat cancelled').slice(0, 200)],
          );
        }
        await client.query('COMMIT');
        return {
          body: {
            seat: { id, status: 'cancelled', attendee_email: seat.attendee_email },
            credit_note_cents: seat.order_status === 'paid' ? seat.unit_price_cents : 0,
            _links: { order: `/enrollments/${seat.order_id}` },
          },
        };
      }

      // transfer: free the seat, invite the new email, keep the enrolment active.
      const { rows: matched } = await client.query<{ id: string }>(
        'SELECT id FROM users WHERE lower(email) = $1',
        [toEmail],
      );
      const assignedUser = matched[0]?.id ?? null;
      const raw = randomBytes(18).toString('base64url');

      await client.query(
        `UPDATE seats SET attendee_email = $2, assigned_user_id = $3, status = 'assigned' WHERE id = $1`,
        [id, toEmail, assignedUser],
      );
      await client.query(
        `UPDATE enrollments SET user_id = $2, access_status = 'active' WHERE seat_id = $1`,
        [id, assignedUser],
      );
      await client.query(
        `INSERT INTO claim_tokens (id, token_hash, seat_id, email, expires_at)
         VALUES ($1, $2, $3, $4, now() + interval '14 days')`,
        [newId('clm'), claimHash(raw), id, toEmail],
      );
      await client.query('COMMIT');

      const link = `${BASE}/rejoindre/${raw}`;
      if (toEmail) {
        const t = templates.invite('Votre organisation', seat.course_title, link);
        await sendEmail({ to: toEmail, template: 'invite', subject: t.subject, text: t.text, orderId: seat.order_id });
      }

      return {
        body: {
          seat: { id, status: 'assigned', attendee_email: toEmail },
          _links: { enrollment: `/enrollments/${seat.order_id}` },
        },
      };
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      throw err;
    } finally {
      client.release();
    }
  });
}
