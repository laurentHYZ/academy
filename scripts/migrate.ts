import { ensureMigrations } from '../lib/migrate';
import { pool } from '../lib/pool';

async function main() {
  const started = Date.now();
  await ensureMigrations();
  const { rows } = await pool.query<{ filename: string }>(
    'SELECT filename FROM schema_migrations ORDER BY filename',
  );
  console.log(`migrations ok (${Date.now() - started}ms): ${rows.map((r) => r.filename).join(', ')}`);
  await pool.end();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
