import { Pool } from 'pg';

const g = globalThis as unknown as { __academyPool?: Pool };

export const pool =
  g.__academyPool ??
  new Pool({
    connectionString: process.env.DATABASE_URL,
    max: Number(process.env.PG_POOL_MAX ?? 5),
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 10_000,
  });

if (!g.__academyPool) g.__academyPool = pool;
