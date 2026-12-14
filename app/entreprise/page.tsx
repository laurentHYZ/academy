import Link from 'next/link';
import { Shell } from '@/components/chrome';
import { CompanyForm } from '@/components/CompanyForm';
import { currentUser } from '@/lib/auth';
import { q } from '@/lib/db';
import { money, range } from '@/lib/i18n';

export const dynamic = 'force-dynamic';

export default async function CompanyPage({ searchParams }: { searchParams: Promise<{ cohort?: string }> }) {
  const { cohort } = await searchParams;
  const user = await currentUser();

  const { rows } = await q<{
    id: string; title: string; start_date: string; end_date: string;
    price_cents: number; available: number;
  }>(
    `SELECT co.id, c.title_fr AS title,
            to_char(co.start_date, 'YYYY-MM-DD') AS start_date,
            to_char(co.end_date, 'YYYY-MM-DD') AS end_date,
            co.price_cents, ca.available::int
       FROM cohorts co
       JOIN courses c ON c.id = co.course_id
       JOIN LATERAL cohort_availability(co.id) ca ON true
      WHERE co.status = 'open' AND co.start_date >= CURRENT_DATE AND ca.available >= 2
      ORDER BY co.start_date`,
  );

  const selected = rows.find((r) => r.id === cohort) ?? rows[0];

  return (
    <Shell lang="fr">
      <div className="detail">
        <span className="kicker">Entreprise</span>
        <h1>Former une équipe entière</h1>
        <p className="summary">
          De 2 à 10 places sur la même cohorte. À partir de 5 places, 590 € par personne.
          Facture à l’organisation ou carte, participants invités par email.
        </p>

        {rows.length === 0 && <p className="muted">Aucune session ouverte pour le moment.</p>}

        {selected && (
          <>
            <h2>Sessions disponibles</h2>
            <ul className="sessions">
              {rows.map((r) => (
                <li key={r.id} className={r.id === selected.id ? 'selected' : ''}>
                  <span>{r.title} — {range(r.start_date, r.end_date, 'fr')}</span>
                  <span>
                    {r.available} places · {money(r.price_cents, 'fr')}/pers.
                    {r.id !== selected.id && <Link href={`/entreprise?cohort=${r.id}`}> choisir</Link>}
                  </span>
                </li>
              ))}
            </ul>

            {user ? (
              <CompanyForm
                cohortId={selected.id}
                unitCents={selected.price_cents}
                seatsLeft={selected.available}
                hasOrg={Boolean(user.organization_id)}
              />
            ) : (
              <div className="notice-box">
                <p>Connectez-vous pour demander un devis entreprise.</p>
                <p>
                  <Link className="cta" href={`/connexion?next=${encodeURIComponent('/entreprise')}`}>Se connecter</Link>
                </p>
              </div>
            )}
          </>
        )}
      </div>
    </Shell>
  );
}
