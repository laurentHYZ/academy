import { q } from './db';
import type { Lang } from './i18n';

export interface CohortView {
  id: string;
  start_date: string;
  end_date: string;
  price_cents: number;
  capacity: number;
  available: number;
}

export interface OfferingView {
  id: string;
  slug: string;
  title: string;
  summary: string;
  level: string;
  price_cents: number;
  cohorts: CohortView[];
}

const COHORT_JSON = `json_agg(json_build_object(
    'id', co.id,
    'start_date', to_char(co.start_date, 'YYYY-MM-DD'),
    'end_date', to_char(co.end_date, 'YYYY-MM-DD'),
    'price_cents', co.price_cents,
    'capacity', ca.capacity::int,
    'available', ca.available::int
  ) ORDER BY co.start_date) FILTER (WHERE co.id IS NOT NULL)`;

export async function listOfferings(opts: { lang?: Lang; q?: string; courseId?: string } = {}): Promise<OfferingView[]> {
  const lang = opts.lang ?? 'fr';
  const search = opts.q?.trim() ? `%${opts.q.trim()}%` : null;

  const { rows } = await q<any>(
    `SELECT c.id, c.slug,
            CASE WHEN $1 = 'en' THEN c.title_en ELSE c.title_fr END AS title,
            CASE WHEN $1 = 'en' THEN c.summary_en ELSE c.summary_fr END AS summary,
            c.level, c.price_cents,
            COALESCE(${COHORT_JSON}, '[]') AS cohorts
       FROM courses c
       LEFT JOIN cohorts co
              ON co.course_id = c.id
             AND co.status = 'open'
             AND co.start_date >= CURRENT_DATE
       LEFT JOIN LATERAL cohort_availability(co.id) ca ON true
      WHERE c.status = 'published'
        AND ($2::text IS NULL OR c.title_fr ILIKE $2 OR c.title_en ILIKE $2
             OR c.summary_fr ILIKE $2 OR c.summary_en ILIKE $2)
        AND ($3::text IS NULL OR c.id = $3)
      GROUP BY c.id
      ORDER BY min(co.start_date) NULLS LAST, c.title_fr`,
    [lang, search, opts.courseId ?? null],
  );

  return rows.map((r) => ({
    id: r.id,
    slug: r.slug,
    title: r.title,
    summary: r.summary,
    level: r.level,
    price_cents: r.price_cents,
    cohorts: r.cohorts ?? [],
  }));
}

export interface CourseDetail {
  id: string;
  slug: string;
  title: string;
  summary: string;
  level: string;
  price_cents: number;
  lessons: { position: number; title: string; body_md: string }[];
  cohorts: CohortView[];
}

export async function getCourse(slug: string, lang: Lang = 'fr'): Promise<CourseDetail | null> {
  const { rows } = await q<any>(
    `SELECT id, slug, title_fr, title_en, summary_fr, summary_en, level, price_cents,
            CASE WHEN $2 = 'en' THEN title_en ELSE title_fr END AS title,
            CASE WHEN $2 = 'en' THEN summary_en ELSE summary_fr END AS summary
       FROM courses WHERE slug = $1 AND status = 'published'`,
    [slug, lang],
  );
  if (rows.length === 0) return null;
  const course = rows[0];
  const [lessons, cohorts] = await Promise.all([
    q<{ position: number; title: string; body_md: string }>(
      `SELECT position,
              CASE WHEN $2 = 'en' THEN title_en ELSE title_fr END AS title,
              body_md
         FROM lessons WHERE course_id = $1 ORDER BY position`,
      [course.id, lang],
    ),
    q<any>(
      `SELECT co.id, to_char(co.start_date, 'YYYY-MM-DD') AS start_date,
              to_char(co.end_date, 'YYYY-MM-DD') AS end_date,
              co.price_cents, ca.capacity::int, ca.available::int
         FROM cohorts co
         JOIN LATERAL cohort_availability(co.id) ca ON true
        WHERE co.course_id = $1 AND co.status = 'open' AND co.start_date >= CURRENT_DATE
        ORDER BY co.start_date`,
      [course.id],
    ),
  ]);
  return { ...course, lessons: lessons.rows, cohorts: cohorts.rows };
}
