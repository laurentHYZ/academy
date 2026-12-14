import { handleOp } from '@/lib/api';
import { q } from '@/lib/db';
import { apiError } from '@/lib/errors';

export const dynamic = 'force-dynamic';

const DEFAULT_MAX_HOLDS = 2;

export function POST(request: Request) {
  return handleOp('hold_seats', request, async (ctx) => {
    const body = ctx.body as { cohort_id: string; seats: number; quote_id?: string };

    // Per-client hold limit: rows in holds, not seats, so one agent cannot carpet
    // a cohort with speculative holds.
    let maxHolds = DEFAULT_MAX_HOLDS;
    if (ctx.actor.clientId) {
      const { rows } = await q<{ max_concurrent_holds: number; max_seats_per_hold: number }>(
        'SELECT max_concurrent_holds, max_seats_per_hold FROM agent_clients WHERE id = $1',
        [ctx.actor.clientId],
      );
      if (rows[0]) maxHolds = rows[0].max_concurrent_holds;
    }

    const { rows: active } = await q<{ n: string }>(
      "SELECT count(*) AS n FROM holds WHERE owner_type = $1 AND owner_id = $2 AND expires_at > now()",
      [ctx.actor.type, ctx.actor.key],
    );
    if (Number(active[0].n) >= maxHolds) {
      throw apiError('hold_limit_reached', { limit: maxHolds });
    }

    if (body.quote_id) {
      const { rows } = await q<{ owner_id: string; expires_at: Date; payload: { input?: { ref_id?: string } } }>(
        'SELECT owner_id, expires_at, payload FROM quotes WHERE id = $1',
        [body.quote_id],
      );
      const quote = rows[0];
      if (!quote) throw apiError('quote_stale', { reason: 'unknown_quote' });
      if (quote.owner_id !== ctx.actor.key) throw apiError('forbidden');
      if (new Date(quote.expires_at).getTime() < Date.now()) throw apiError('quote_stale', { reason: 'expired' });
      if (quote.payload?.input?.ref_id && quote.payload.input.ref_id !== body.cohort_id) {
        throw apiError('quote_stale', { reason: 'different_cohort' });
      }
    }

    if (ctx.dryRun) {
      const { rows } = await q<{ available: number; next_cohort_id: string | null }>(
        `SELECT ca.available::int, next_cohort(c.course_id, c.start_date, $2) AS next_cohort_id
           FROM cohorts c JOIN LATERAL cohort_availability(c.id) ca ON true WHERE c.id = $1`,
        [body.cohort_id, body.seats],
      );
      if (rows.length === 0) throw apiError('cohort_not_found');
      if (rows[0].available < body.seats) {
        throw apiError('cohort_full', { available: rows[0].available, next_cohort_id: rows[0].next_cohort_id });
      }
      return {
        body: {
          hold: {
            id: null,
            cohort_id: body.cohort_id,
            seats: body.seats,
            quote_id: body.quote_id ?? null,
            expires_at: new Date(Date.now() + 20 * 60_000).toISOString(),
            available: rows[0].available,
          },
        },
      };
    }

    const { rows } = await q<{ r: { ok: boolean; code?: string; available?: number; hold_id?: string } }>(
      'SELECT reserve_seats($1, $2, $3, $4) AS r',
      [body.cohort_id, body.seats, ctx.actor.type, ctx.actor.key],
    );
    const result = rows[0].r;

    if (!result.ok) {
      if (result.code === 'cohort_full') {
        const { rows: next } = await q<{ next_cohort_id: string | null }>(
          `SELECT next_cohort(c.course_id, c.start_date, $2) AS next_cohort_id
             FROM cohorts c WHERE c.id = $1`,
          [body.cohort_id, body.seats],
        );
        throw apiError('cohort_full', {
          available: result.available ?? 0,
          next_cohort_id: next[0]?.next_cohort_id ?? null,
        });
      }
      throw apiError(result.code === 'cohort_not_found' ? 'cohort_not_found' : 'cohort_full');
    }

    const { rows: holdRows } = await q<{ id: string; expires_at: Date; seats: number }>(
      'SELECT id, expires_at, seats FROM holds WHERE id = $1',
      [result.hold_id],
    );
    const hold = holdRows[0];

    if (body.quote_id) {
      await q('UPDATE quotes SET order_id = NULL WHERE id = $1', [body.quote_id]);
    }

    return {
      status: 201,
      body: {
        hold: {
          id: hold.id,
          cohort_id: body.cohort_id,
          seats: hold.seats,
          quote_id: body.quote_id ?? null,
          expires_at: hold.expires_at,
          seats_left: result.available ?? null,
        },
        _links: { next: '/checkouts', availability: `/cohorts/${body.cohort_id}/availability` },
      },
    };
  });
}
