import { createHash } from 'node:crypto';
import { pool } from '@/lib/pool';
import { q } from '@/lib/db';
import { createSession, hashPassword, newId } from '@/lib/auth';

export const dynamic = 'force-dynamic';

const claimHash = (raw: string) => createHash('sha256').update(raw).digest('hex');

export async function POST(request: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const form = await request.formData().catch(() => null);
  const name = String(form?.get('name') ?? '').trim();
  const password = String(form?.get('password') ?? '');
  const wantsJson = (request.headers.get('accept') ?? '').includes('application/json');

  if (password.length < 8) {
    return wantsJson
      ? Response.json({ error: { code: 'invalid_body', fix: 'Use at least 8 characters.' } }, { status: 422 })
      : Response.redirect(new URL(`/rejoindre/${token}?error=password`, request.url), 303);
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const { rows } = await client.query<{
      id: string; seat_id: string; email: string; claimed_at: Date | null; expires_at: Date;
      cohort_id: string; course_id: string;
    }>(
      `SELECT ct.id, ct.seat_id, ct.email, ct.claimed_at, ct.expires_at,
              s.cohort_id, co.course_id
         FROM claim_tokens ct
         JOIN seats s ON s.id = ct.seat_id
         JOIN cohorts co ON co.id = s.cohort_id
        WHERE ct.token_hash = $1
        FOR UPDATE OF ct`,
      [claimHash(token)],
    );
    const claim = rows[0];
    if (!claim || claim.claimed_at || new Date(claim.expires_at).getTime() < Date.now()) {
      await client.query('ROLLBACK');
      return wantsJson
        ? Response.json({ error: { code: 'not_found', fix: 'Ask the organisation for a new invite.' } }, { status: 404 })
        : Response.redirect(new URL('/connexion?error=claim_expired', request.url), 303);
    }

    const { rows: existing } = await client.query<{ id: string }>(
      'SELECT id FROM users WHERE lower(email) = lower($1)',
      [claim.email],
    );

    let userId: string;
    if (existing[0]) {
      userId = existing[0].id;
    } else {
      userId = newId('usr');
      const hash = await hashPassword(password);
      await client.query(
        `INSERT INTO users (id, email, name, password_hash) VALUES ($1, $2, $3, $4)`,
        [userId, claim.email.toLowerCase(), name || claim.email.split('@')[0], hash],
      );
    }

    await client.query(`UPDATE claim_tokens SET claimed_at = now() WHERE id = $1`, [claim.id]);
    await client.query(
      `UPDATE seats SET assigned_user_id = $2, status = 'assigned', attendee_email = COALESCE(attendee_email, $3) WHERE id = $1`,
      [claim.seat_id, userId, claim.email],
    );
    await client.query(
      `UPDATE enrollments SET user_id = $2, access_status = 'active' WHERE seat_id = $1`,
      [claim.seat_id, userId],
    );
    await client.query('COMMIT');

    await createSession(userId);
    return wantsJson
      ? Response.json({ ok: true, user_id: userId })
      : Response.redirect(new URL('/mon-compte', request.url), 303);
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    return wantsJson
      ? Response.json({ error: { code: 'internal_error' } }, { status: 500 })
      : Response.redirect(new URL(`/rejoindre/${token}?error=server`, request.url), 303);
  } finally {
    client.release();
  }
}
