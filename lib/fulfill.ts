import { createHash, randomBytes } from 'node:crypto';
import { pool } from './pool';
import { newId } from './auth';
import { sendEmail, templates } from './email';
import { BASE } from './payments';
import type { Actor } from './actor';

export async function writeAudit(input: {
  actor: Actor | null;
  action: string;
  targetType?: string;
  targetId?: string;
  amountCents?: number;
  requestId?: string;
  ip?: string | null;
}): Promise<void> {
  await pool.query(
    `INSERT INTO audit_log (actor_type, actor_id, agent_client_id, action, target_type, target_id, amount_cents, request_id, ip)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
    [
      input.actor ? (input.actor.type === 'agent' ? 'agent' : 'user') : 'system',
      input.actor?.userId ?? input.actor?.key ?? null,
      input.actor?.clientId ?? null,
      input.action,
      input.targetType ?? null,
      input.targetId ?? null,
      input.amountCents ?? null,
      input.requestId ?? null,
      input.ip ?? null,
    ],
  ).catch(() => {});
}

const claimHash = (raw: string) => createHash('sha256').update(raw).digest('hex');

/**
 * The one place an order becomes real. Idempotent: a webhook replay finds
 * status='paid' and returns without creating a second set of seats.
 */
export async function markOrderPaid(orderId: string): Promise<{ alreadyPaid: boolean }> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const { rows: orderRows } = await client.query<{
      id: string; buyer_user_id: string | null; organization_id: string | null;
      status: string; total_cents: number; currency: string; vat_note: string | null;
    }>('SELECT * FROM orders WHERE id = $1 FOR UPDATE', [orderId]);
    const order = orderRows[0];
    if (!order) throw new Error(`order ${orderId} not found`);
    if (order.status === 'paid') {
      await client.query('ROLLBACK');
      return { alreadyPaid: true };
    }

    const { rows: lines } = await client.query<{
      product_type: string; ref_id: string | null; label: string; seats: number; unit_price_cents: number;
    }>('SELECT product_type, ref_id, label, seats, unit_price_cents FROM order_lines WHERE order_id = $1', [orderId]);

    const { rows: attendees } = await client.query<{ email: string; name: string | null }>(
      'SELECT email, name FROM order_attendee WHERE order_id = $1 ORDER BY email',
      [orderId],
    );
    const attendeeEmails = attendees.map((a) => a.email);

    const { rows: buyer } = order.buyer_user_id
      ? await client.query<{ email: string; name: string }>('SELECT email, name FROM users WHERE id = $1', [order.buyer_user_id])
      : { rows: [] as { email: string; name: string }[] };
    const fallbackEmail = buyer[0]?.email ?? attendeeEmails[0] ?? null;

    const invitations: { email: string; link: string; course: string }[] = [];
    let seatCursor = 0;

    for (const line of lines) {
      if (line.product_type === 'cohort' || line.product_type === 'company_block') {
        const { rows: cohortRows } = await client.query<{ course_id: string; title_fr: string }>(
          `SELECT co.course_id, c.title_fr FROM cohorts co JOIN courses c ON c.id = co.course_id WHERE co.id = $1`,
          [line.ref_id],
        );
        const cohort = cohortRows[0];
        if (!cohort) continue;

        for (let i = 0; i < line.seats; i += 1) {
          const email = attendeeEmails[seatCursor] ?? null;
          seatCursor += 1;
          const seatId = newId('seat');
          const { rows: matched } = email
            ? await client.query<{ id: string }>('SELECT id FROM users WHERE lower(email) = lower($1)', [email])
            : { rows: [] as { id: string }[] };
          const assignedUser = matched[0]?.id ?? null;

          await client.query(
            `INSERT INTO seats (id, cohort_id, status, attendee_email, order_id, assigned_user_id)
             VALUES ($1, $2, $3, $4, $5, $6)`,
            [seatId, line.ref_id, email ? 'assigned' : 'paid', email, orderId, assignedUser],
          );
          await client.query(
            `INSERT INTO enrollments (id, user_id, product_type, course_id, cohort_id, seat_id, order_id, access_status)
             VALUES ($1, $2, $3, $4, $5, $6, $7, 'active')`,
            [newId('enr'), assignedUser ?? order.buyer_user_id, line.product_type, cohort.course_id, line.ref_id, seatId, orderId],
          );

          if (email && !assignedUser) {
            const raw = randomBytes(18).toString('base64url');
            await client.query(
              `INSERT INTO claim_tokens (id, token_hash, seat_id, email, expires_at)
               VALUES ($1, $2, $3, $4, now() + interval '14 days')`,
              [newId('clm'), claimHash(raw), seatId, email],
            );
            invitations.push({ email, link: `${BASE}/rejoindre/${raw}`, course: cohort.title_fr });
          }
        }
      }

      if (line.product_type === 'call') {
        await client.query(`UPDATE call_slots SET status = 'booked' WHERE id = $1`, [line.ref_id]);
        const email = attendeeEmails[0] ?? fallbackEmail;
        const { rows: slot } = await client.query<{ starts_at: Date; meeting_url: string | null }>(
          'SELECT starts_at, meeting_url FROM call_slots WHERE id = $1',
          [line.ref_id],
        );
        await client.query(
          `INSERT INTO call_bookings (id, slot_id, order_id, attendee_email, status, meeting_url)
           VALUES ($1, $2, $3, $4, 'booked', $5)
           ON CONFLICT (slot_id) DO NOTHING`,
          [newId('cal'), line.ref_id, orderId, email ?? 'inconnu@example.com', slot[0]?.meeting_url ?? null],
        );
        await client.query(
          `INSERT INTO enrollments (id, user_id, product_type, call_slot_id, order_id, access_status)
           VALUES ($1, $2, 'call', $3, $4, 'active')`,
          [newId('enr'), order.buyer_user_id, line.ref_id, orderId],
        );
      }

      if (line.product_type === 'playbook') {
        const { rows: course } = await client.query<{ id: string; title_fr: string }>(
          'SELECT id, title_fr FROM courses WHERE id = $1',
          [line.ref_id],
        );
        if (course[0]) {
          await client.query(
            `INSERT INTO enrollments (id, user_id, product_type, course_id, order_id, access_status)
             VALUES ($1, $2, 'playbook', $3, $4, 'active')`,
            [newId('enr'), order.buyer_user_id, course[0].id, orderId],
          );
        }
      }
    }

    await client.query(
      `UPDATE orders SET status = 'paid', paid_at = now() WHERE id = $1 AND status <> 'paid'`,
      [orderId],
    );
    await client.query('DELETE FROM holds WHERE order_id = $1', [orderId]);

    await client.query('COMMIT');

    const label = lines.map((l) => l.label).join(', ');
    const total = new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR' }).format(order.total_cents / 100);
    if (fallbackEmail) {
      const t = templates.receipt(buyer[0]?.name ?? 'vous', label, total, orderId);
      await sendEmail({ to: fallbackEmail, template: 'receipt', subject: t.subject, text: t.text, orderId });
    }
    for (const inv of invitations) {
      const t = templates.invite('Votre organisation', inv.course, inv.link);
      await sendEmail({ to: inv.email, template: 'invite', subject: t.subject, text: t.text, orderId });
    }

    return { alreadyPaid: false };
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

/** Sweep: expired holds free capacity by the clock, this only clears rows. */
export async function sweepHolds(): Promise<number> {
  const { rowCount } = await pool.query('DELETE FROM holds WHERE expires_at < now() - interval \'1 hour\'');
  return rowCount ?? 0;
}
