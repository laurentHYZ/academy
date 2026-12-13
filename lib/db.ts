import type { QueryResult, QueryResultRow } from 'pg';
import { ensureMigrations } from './migrate';
import { pool } from './pool';

export { pool };

/** Every query waits for migrations, so a cold container never hits a missing table. */
export async function q<T extends QueryResultRow = QueryResultRow>(
  text: string,
  params: unknown[] = [],
): Promise<QueryResult<T>> {
  await ensureMigrations();
  return pool.query<T>(text, params);
}
