import { handleOp } from '@/lib/api';
import { q } from '@/lib/db';
import { apiError } from '@/lib/errors';

export const dynamic = 'force-dynamic';

export function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return handleOp('get_enrollment_status', request, async (ctx) => {
    const { id } = await params;

    // The id may be an enrollment id or an order id — checkout returns the order
    // first, and an agent polling "did it go through?" should not have to know which.
    const { rows: byEnrollment } = await q<{
      id: string; access_status: string; product_type: string;
      course_title: string | null; cohort_id: string | null; start_date: string | null; end_date: string | null;
      seat_id: string | null; attendee_email: string | null; order_id: string; buyer_user_id: string | null;
      organization_id: string | null; meeting_url: string | null; starts_at: Date | null;
    }>(
      `SELECT e.id, e.access_status, e.product_type, c.title_fr AS course_title,
              e.cohort_id, to_char(co.start_date, 'YYYY-MM-DD') AS start_date,
              to_char(co.end_date, 'YYYY-MM-DD') AS end_date,
              e.seat_id, s.attendee_email, e.order_id, o.buyer_user_id, o.organization_id,
              cb.meeting_url, cs.starts_at
         FROM enrollments e
         LEFT JOIN courses c ON c.id = e.course_id
         LEFT JOIN cohorts co ON co.id = e.cohort_id
         LEFT JOIN seats s ON s.id = e.seat_id
         LEFT JOIN orders o ON o.id = e.order_id
         LEFT JOIN call_slots cs ON cs.id = e.call_slot_id
         LEFT JOIN call_bookings cb ON cb.slot_id = e.call_slot_id
        WHERE e.id = $1`,
      [id],
    );

    if (byEnrollment.length > 0) {
      const e = byEnrollment[0];
      const allowed =
        ctx.actor.scopes.includes('org:manage') &&
        (e.buyer_user_id === ctx.actor.userId || (ctx.actor.orgId && e.organization_id === ctx.actor.orgId));
      if (!allowed) throw apiError('forbidden');

      return {
        body: {
          enrollment: {
            id: e.id,
            access_status: e.access_status,
            product_type: e.product_type,
            course: e.course_title,
            cohort: e.cohort_id ? { id: e.cohort_id, start_date: e.start_date, end_date: e.end_date } : null,
            seat_id: e.seat_id,
            attendee_email: e.attendee_email,
            meeting_url: e.meeting_url,
            starts_at: e.starts_at,
            order_id: e.order_id,
          },
          _links: { order: `/enrollments/${e.order_id}` },
        },
      };
    }

    const { rows: byOrder } = await q<{
      id: string; status: string; total_cents: number; buyer_user_id: string | null;
      organization_id: string | null; enrollment_ids: string[] | null; access_statuses: string[] | null;
    }>(
      `SELECT o.id, o.status, o.total_cents, o.buyer_user_id, o.organization_id,
              array_agg(e.id) FILTER (WHERE e.id IS NOT NULL) AS enrollment_ids,
              array_agg(e.access_status) FILTER (WHERE e.id IS NOT NULL) AS access_statuses
         FROM orders o LEFT JOIN enrollments e ON e.order_id = o.id
        WHERE o.id = $1
        GROUP BY o.id`,
      [id],
    );
    const order = byOrder[0];
    if (!order) throw apiError('not_found');
    const allowed =
      ctx.actor.scopes.includes('org:manage') &&
      (order.buyer_user_id === ctx.actor.userId || (ctx.actor.orgId && order.organization_id === ctx.actor.orgId));
    if (!allowed) throw apiError('forbidden');

    return {
      body: {
        order: {
          id: order.id,
          status: order.status,
          total_cents: order.total_cents,
          access_status: order.status === 'paid' ? 'active' : order.status === 'pending_approval' ? 'pending' : 'pending',
          enrollment_ids: order.enrollment_ids ?? [],
        },
        _links: order.enrollment_ids?.[0] ? { enrollment: `/enrollments/${order.enrollment_ids[0]}` } : {},
      },
    };
  });
}
