import Link from 'next/link';
import type { OfferingView } from '@/lib/catalog';
import { dict, money, range, type Lang } from '@/lib/i18n';

export function Catalogue({ lang, offerings }: { lang: Lang; offerings: OfferingView[] }) {
  const t = dict[lang];
  const base = lang === 'fr' ? '/formations' : '/en/courses';

  return (
    <section id="catalogue" className="catalogue">
      <h2>{t.catalogue.title}</h2>
      <ul className="cards">
        {offerings.map((course) => {
          const next = course.cohorts[0];
          return (
            <li key={course.id} className="card">
              <div className="card-top">
                <span className="level">{course.level}</span>
                <span className="price">{money(next?.price_cents ?? course.price_cents, lang)}</span>
              </div>
              <h3>
                <Link href={`${base}/${course.slug}`}>{course.title}</Link>
              </h3>
              <p className="summary">{course.summary}</p>
              <dl className="cohorts">
                {course.cohorts.map((c) => (
                  <div key={c.id} className="cohort-row">
                    <dt>{range(c.start_date, c.end_date, lang)}</dt>
                    <dd>
                      {c.available > 0 ? (
                        <span className="seats">
                          <strong>{c.available}</strong> {t.catalogue.seats}
                        </span>
                      ) : (
                        <span className="seats full">{t.catalogue.full}</span>
                      )}
                    </dd>
                  </div>
                ))}
                {course.cohorts.length === 0 && <p className="seats full">{t.catalogue.full}</p>}
              </dl>
              <div className="card-actions">
                {next && next.available > 0 && (
                  <Link className="cta solid" href={`/reserver?cohort=${next.id}`}>
                    {lang === 'fr' ? 'Réserver' : 'Book'}
                  </Link>
                )}
                <Link className="cta" href={`${base}/${course.slug}`}>
                  {t.catalogue.cta}
                </Link>
              </div>
            </li>
          );
        })}
        {offerings.length === 0 && <li className="card empty">—</li>}
      </ul>
    </section>
  );
}
