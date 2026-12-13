import { pool } from '@/lib/pool';
import { ensureMigrations } from '@/lib/migrate';

export const dynamic = 'force-dynamic';

export async function GET() {
  const started = Date.now();
  try {
    await ensureMigrations();
    const { rows } = await pool.query<{ migrations: string; version: string }>(
      `SELECT (SELECT count(*) FROM schema_migrations)::text AS migrations,
              current_setting('server_version') AS version`,
    );
    return Response.json(
      {
        status: 'ok',
        service: 'academy',
        migrations: Number(rows[0].migrations),
        db: `postgres ${rows[0].version}`,
        latency_ms: Date.now() - started,
      },
      { headers: { 'cache-control': 'no-store' } },
    );
  } catch (err) {
    console.error('[health] db unreachable', err);
    return Response.json(
      { status: 'error', service: 'academy', error: (err as Error).message },
      { status: 503, headers: { 'cache-control': 'no-store' } },
    );
  }
}
