import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Shell } from '@/components/chrome';
import { getCourse } from '@/lib/catalog';
import { dict, money, range } from '@/lib/i18n';

export const dynamic = 'force-dynamic';

export default async function CoursePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const course = await getCourse(slug, 'fr');
  if (!course) notFound();

  const t = dict.fr.detail;

  return (
    <Shell lang="fr">
      <article className="detail">
        <Link className="back" href="/#catalogue">
          {t.back}
        </Link>
        <h1>{course.title}</h1>
        <p className="summary">{course.summary}</p>

        <h2>{t.cohorts}</h2>
        <ul className="sessions">
          {course.cohorts.map((c) => (
            <li key={c.id}>
              <span>{range(c.start_date, c.end_date, 'fr')}</span>
              <span>
                {c.available > 0 ? `${c.available} ${t.seats}` : 'complet'} ·{' '}
                <strong>{money(c.price_cents, 'fr')}</strong>
              </span>
            </li>
          ))}
          {course.cohorts.length === 0 && <li>Aucune session ouverte pour le moment.</li>}
        </ul>

        <h2>{t.price}</h2>
        <p>
          <strong>{money(course.price_cents, 'fr')}</strong> par personne, deux demi-journées.
        </p>
        <p className="vat">{t.vat}</p>

        <p className="notice">{t.soon}</p>

        {course.lessons.length > 0 && (
          <>
            <h2>{t.programme}</h2>
            <ol>
              {course.lessons.map((l) => (
                <li key={l.position}>
                  <strong>{l.title}</strong>
                </li>
              ))}
            </ol>
          </>
        )}
      </article>
    </Shell>
  );
}
