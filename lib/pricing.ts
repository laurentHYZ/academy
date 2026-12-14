import { q } from './db';
import { apiError } from './errors';
import type { Lang } from './i18n';

export const VAT_NOTE = 'TVA non applicable, art. 261-4-4° CGI';

export const PRICES = {
  seat: 69_000,
  seatCompany: 59_000,
  call: 19_000,
  playbook: 14_900,
} as const;

export type ProductType = 'cohort' | 'company_block' | 'call' | 'playbook';

export interface QuoteLine {
  product_type: ProductType;
  ref_id: string;
  label: string;
  seats: number;
  unit_price_cents: number;
  subtotal_cents: number;
  vat_rate: number;
  vat_cents: number;
}

export interface ComputedQuote {
  lines: QuoteLine[];
  subtotal_cents: number;
  vat_cents: number;
  total_cents: number;
  vat_note: string;
  available?: number;
  next_cohort_id?: string | null;
}

/**
 * Single pricing rule. Cohort seats are 690, a company block is 590 per seat from
 * 5 seats, and both are refused when the cohort cannot take them.
 */
export async function priceQuote(input: {
  product_type: ProductType;
  ref_id: string;
  seats?: number;
  lang?: Lang;
}): Promise<ComputedQuote> {
  const lang: Lang = input.lang === 'en' ? 'en' : 'fr';
  const seats = Math.max(1, Math.min(10, Math.trunc(input.seats ?? 1)));

  if (input.product_type === 'cohort' || input.product_type === 'company_block') {
    const { rows } = await q<{
      id: string; title_fr: string; title_en: string; price_cents: number;
      available: number; capacity: number; next_cohort_id: string | null; start_date: string;
    }>(
      `SELECT co.id, c.title_fr, c.title_en, co.price_cents,
              ca.available::int, ca.capacity::int,
              next_cohort(co.course_id, co.start_date, $2) AS next_cohort_id,
              to_char(co.start_date, 'YYYY-MM-DD') AS start_date
         FROM cohorts co
         JOIN courses c ON c.id = co.course_id
         JOIN LATERAL cohort_availability(co.id) ca ON true
        WHERE co.id = $1 AND co.status = 'open'`,
      [input.ref_id, seats],
    );
    if (rows.length === 0) throw apiError('cohort_not_found');
    const cohort = rows[0];

    if (cohort.available < seats) {
      throw apiError('cohort_full', {
        available: cohort.available,
        next_cohort_id: cohort.next_cohort_id,
      });
    }

    const unit = input.product_type === 'company_block' && seats >= 5 ? PRICES.seatCompany : PRICES.seat;
    const unitFromCohort = cohort.price_cents || unit;
    const price = input.product_type === 'company_block' && seats >= 5 ? unit : unitFromCohort;
    const label = lang === 'en' ? cohort.title_en : cohort.title_fr;

    return {
      lines: [{
        product_type: input.product_type,
        ref_id: cohort.id,
        label: `${label} — ${cohort.start_date}`,
        seats,
        unit_price_cents: price,
        subtotal_cents: price * seats,
        vat_rate: 0,
        vat_cents: 0,
      }],
      subtotal_cents: price * seats,
      vat_cents: 0,
      total_cents: price * seats,
      vat_note: VAT_NOTE,
      available: cohort.available,
      next_cohort_id: cohort.next_cohort_id,
    };
  }

  if (input.product_type === 'call') {
    const { rows } = await q<{ id: string; price_cents: number; starts_at: Date; status: string }>(
      'SELECT id, price_cents, starts_at, status FROM call_slots WHERE id = $1',
      [input.ref_id],
    );
    if (rows.length === 0) throw apiError('seat_taken', { reason: 'slot_not_found' });
    if (rows[0].status !== 'open') throw apiError('seat_taken', { reason: 'slot_booked' });
    return {
      lines: [{
        product_type: 'call',
        ref_id: rows[0].id,
        label: `Appel 1:1 — ${rows[0].starts_at.toISOString()}`,
        seats: 1,
        unit_price_cents: rows[0].price_cents,
        subtotal_cents: rows[0].price_cents,
        vat_rate: 0,
        vat_cents: 0,
      }],
      subtotal_cents: rows[0].price_cents,
      vat_cents: 0,
      total_cents: rows[0].price_cents,
      vat_note: VAT_NOTE,
    };
  }

  const { rows } = await q<{ id: string; title_fr: string; title_en: string; playbook_price_cents: number }>(
    'SELECT id, title_fr, title_en, playbook_price_cents FROM courses WHERE id = $1 OR slug = $1',
    [input.ref_id],
  );
  if (rows.length === 0) throw apiError('cohort_not_found', { reason: 'course_not_found' });
  const course = rows[0];
  return {
    lines: [{
      product_type: 'playbook',
      ref_id: course.id,
      label: `${lang === 'en' ? course.title_en : course.title_fr} — playbook`,
      seats: 1,
      unit_price_cents: course.playbook_price_cents,
      subtotal_cents: course.playbook_price_cents,
      vat_rate: 0,
      vat_cents: 0,
    }],
    subtotal_cents: course.playbook_price_cents,
    vat_cents: 0,
    total_cents: course.playbook_price_cents,
    vat_note: VAT_NOTE,
  };
}
