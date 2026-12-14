import { createHash } from 'node:crypto';
import { pool } from './pool';
import { q } from './db';

export interface IdempotencyHit {
  replayed: boolean;
  response?: { status: number; body: unknown };
  conflict?: boolean;
}

/**
 * Claims the key before the side effect runs. Two concurrent retries of the same
 * request: one wins the INSERT, the other sees a pending row and is refused.
 */
export async function claimIdempotency(
  key: string | null,
  endpoint: string,
  actor: string,
  body: unknown,
): Promise<IdempotencyHit> {
  if (!key) return { replayed: false };

  const requestHash = createHash('sha256').update(JSON.stringify(body ?? null)).digest('hex');
  const { rows } = await pool.query<{ request_hash: string; state: string; status_code: number | null; response_json: unknown }>(
    `INSERT INTO idempotency (key, endpoint, actor, request_hash, state)
     VALUES ($1, $2, $3, $4, 'pending')
     ON CONFLICT (key, endpoint, actor) DO NOTHING
     RETURNING request_hash, state, status_code, response_json`,
    [key, endpoint, actor, requestHash],
  );

  if (rows.length > 0) return { replayed: false }; // we own the lock

  const existing = await pool.query<{ request_hash: string; state: string; status_code: number | null; response_json: unknown }>(
    'SELECT request_hash, state, status_code, response_json FROM idempotency WHERE key = $1 AND endpoint = $2 AND actor = $3',
    [key, endpoint, actor],
  );
  const row = existing.rows[0];
  if (!row) return { replayed: false };
  if (row.request_hash !== requestHash) return { replayed: true, conflict: true };
  if (row.state === 'pending') return { replayed: true, conflict: true };
  return { replayed: true, response: { status: row.status_code ?? 200, body: row.response_json } };
}

export async function completeIdempotency(
  key: string | null,
  endpoint: string,
  actor: string,
  status: number,
  body: unknown,
): Promise<void> {
  if (!key) return;
  await q(
    `UPDATE idempotency SET state = 'completed', status_code = $4, response_json = $5, completed_at = now()
      WHERE key = $1 AND endpoint = $2 AND actor = $3`,
    [key, endpoint, actor, status, JSON.stringify(body)],
  );
}

/** Frees the lock when the handler failed, so the key can be retried. */
export async function releaseIdempotency(key: string, endpoint: string, actor: string): Promise<void> {
  await pool.query(
    "DELETE FROM idempotency WHERE key = $1 AND endpoint = $2 AND actor = $3 AND state = 'pending'",
    [key, endpoint, actor],
  ).catch(() => {});
}

/** Locks a seat row for the duration of a transaction. */
export async function withSeatLock<T>(seatId: string, fn: (client: import('pg').PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const { rows } = await client.query('SELECT id FROM seats WHERE id = $1 FOR UPDATE', [seatId]);
    if (rows.length === 0) throw Object.assign(new Error('seat_taken'), { code: 'seat_taken' });
    const out = await fn(client);
    await client.query('COMMIT');
    return out;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}
