import { createHash } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { pool } from './pool';

const LOCK_ID = 78_214_553; // arbitrary, stable: one migration runner at a time

let ready: Promise<void> | null = null;

/** Applies pending migrations once per process. Safe with several replicas booting. */
export function ensureMigrations(): Promise<void> {
  if (!ready) {
    ready = run().catch((err) => {
      ready = null; // let the next request retry instead of caching a failure forever
      throw err;
    });
  }
  return ready;
}

async function run(): Promise<void> {
  const dir = path.join(process.cwd(), 'migrations');
  await pool.query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      filename   text PRIMARY KEY,
      checksum   text NOT NULL,
      applied_at timestamptz NOT NULL DEFAULT now()
    )`);

  const client = await pool.connect();
  try {
    await client.query('SELECT pg_advisory_lock($1)', [LOCK_ID]);
    const files = (await readdir(dir)).filter((f) => f.endsWith('.sql')).sort();
    const appliedRows = await client.query<{ filename: string; checksum: string }>(
      'SELECT filename, checksum FROM schema_migrations',
    );
    const applied = new Map(appliedRows.rows.map((r) => [r.filename, r.checksum]));

    for (const file of files) {
      const sql = await readFile(path.join(dir, file), 'utf8');
      const checksum = createHash('sha256').update(sql).digest('hex').slice(0, 16);
      const previous = applied.get(file);

      if (previous) {
        if (previous !== checksum) {
          throw new Error(`migration ${file} changed after it was applied — add a new migration instead`);
        }
        continue;
      }

      await client.query('BEGIN');
      try {
        await client.query(sql);
        await client.query('INSERT INTO schema_migrations (filename, checksum) VALUES ($1, $2)', [
          file,
          checksum,
        ]);
        await client.query('COMMIT');
        console.log(`[migrate] applied ${file}`);
      } catch (err) {
        await client.query('ROLLBACK');
        throw new Error(`migration ${file} failed: ${(err as Error).message}`);
      }
    }
  } finally {
    await client.query('SELECT pg_advisory_unlock($1)', [LOCK_ID]).catch(() => {});
    client.release();
  }
}
