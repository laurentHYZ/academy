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

export function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return handleOp('assign_seat', request, async (ctx) => {
    const { id } = await params;
    const body = ctx.body as { attendee_email: string; attendee_name?: string };
    const email = body.attendee_email.trim().toLowerCase();
    const name = (body.attendee_name ?? '').slice(0, 80) || null;

    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const { rows } = await client.query<{
        id: string; cohort_id: string; status: string; attendee_email: string | null;
        order_id: string | null; buyer_user_id: string | null; organization_id: string | null; order_status: string;
        course_title: string; course_id: string;
      }>(
        `SELECT s.id, s.cohort_id, s.status, s.attendee_email, s.order_id,
                o.buyer_user_id, o.organization_id, o.status AS order_status,
                c.title_fr AS course_title, co.course_id
           FROM seats s
           JOIN orders o ON o.id = s.order_id
           JOIN cohorts co ON co.id = s.cohort_id
           JOIN courses c ON c.id = co.course_id
          WHERE s.id = $1
          FOR UPDATE OF s`,
        [id],
      );
      const seat = rows[0];
      if (!seat) throw apiError('not_found');
      if (seat.order_status !== 'paid') throw apiError('payment_required');
      if (seat.status === 'cancelled') throw apiError('seat_taken', { reason: 'cancelled' });

      if (seat.attendee_email && seat.attendee_email !== email) {
        throw apiError('seat_taken', { current_attendee: seat.attendee_email.slice(0, 80) });
      }
      if (seat.attendee_email === email) {
        await client.query('COMMIT');
        return {
          body: {
            seat: { id: seat.id, status: seat.status, attendee_email: seat.attendee_email, idempotent: true },
            _links: { enrollment: `/enrollments/${seat.order_id}` },
          },
        };
      }

      const { rows: matched } = await client.query<{ id: string }>(
        'SELECT id FROM users WHERE lower(email) = $1',
        [email],
      );
      const assignedUser = matched[0]?.id ?? null;

      await client.query(
        `UPDATE seats SET attendee_email = $2, attendee_name = COALESCE($3, attendee_name),
                          status = 'assigned', assigned_user_id = $4
          WHERE id = $1`,
        [id, email, name, assignedUser],
      );
      await client.query(
        `UPDATE enrollments SET user_id = COALESCE($2, user_id), access_status = 'active'
          WHERE seat_id = $1`,
        [id, assignedUser],
      );

      let claimLink: string | null = null;
      if (!assignedUser) {
        const raw = randomBytes(18).toString('base64url');
        claimLink = `${BASE}/rejoindre/${raw}`;
        await client.query(
          `INSERT INTO claim_tokens (id, token_hash, seat_id, email, expires_at)
           VALUES ($1, $2, $3, $4, now() + interval '14 days')`,
          [newId('clm'), claimHash(raw), id, email],
        );
      }

      await client.query('COMMIT');

      if (claimLink) {
        const t = templates.invite('Votre organisation', seat.course_title, claimLink);
        await sendEmail({ to: email, template: 'invite', subject: t.subject, text: t.text, orderId: seat.order_id });
      }

      return {
        status: 200,
        body: {
          seat: {
            id,
            status: 'assigned',
            attendee_email: email,
            seat_assigned_user: Boolean(assignedUser),
            claim_link_sent: Boolean(claimLink),
          },
          _links: { enrollment: `/enrollments/${seat.order_id}`, transfer: `/seats/${id}/transfer` },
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

