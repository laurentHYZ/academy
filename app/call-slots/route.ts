import { q } from '@/lib/db';
import { errorResponse, okJson } from '@/lib/errors';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const from = url.searchParams.get('from');
    const to = url.searchParams.get('to');

    const { rows } = await q<{
      id: string; starts_at: Date; duration_min: number; price_cents: number; timezone: string;
    }>(
      `SELECT id, starts_at, duration_min, price_cents,
              'Europe/Paris' AS timezone
         FROM call_slots
        WHERE status = 'open'
          AND ($1::date IS NULL OR starts_at >= $1::date)
          AND ($2::date IS NULL OR starts_at < ($2::date + interval '1 day'))
        ORDER BY starts_at`,
      [from, to],
    );

    return okJson({
      slots: rows.map((s) => ({
        id: s.id,
        starts_at: s.starts_at.toISOString(),
        duration_min: s.duration_min,
        price_cents: s.price_cents,
        timezone: s.timezone,
        _links: { book: `/calls/${s.id}/book` },
      })),
      _links: { spec: '/openapi.json' },
    });
  } catch (err) {
    return errorResponse(err);
  }
}
