import { q } from '@/lib/db';
import { apiError, errorResponse, okJson } from '@/lib/errors';

export const dynamic = 'force-dynamic';

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  try {
    const { rows } = await q<{
      capacity: number; paid: number; held: number; available: number;
      course_id: string; start_date: string; next_cohort_id: string | null;
    }>(
      `SELECT ca.capacity::int, ca.paid::int, ca.held::int, ca.available::int,
              c.course_id,
              to_char(c.start_date, 'YYYY-MM-DD') AS start_date,
              next_cohort(c.course_id, c.start_date, 1) AS next_cohort_id
         FROM cohorts c
         JOIN LATERAL cohort_availability(c.id) ca ON true
        WHERE c.id = $1`,
      [id],
    );
    if (rows.length === 0) throw apiError('cohort_not_found');

    const row = rows[0];
    return okJson({
      cohort_id: id,
      capacity: row.capacity,
      paid: row.paid,
      held: row.held,
      available: row.available,
      next_cohort_id: row.next_cohort_id,
      _links: {
        quote: '/quotes',
        hold: '/holds',
        offering: `/offerings?course_id=${row.course_id}`,
      },
    });
  } catch (err) {
    return errorResponse(err);
  }
}
