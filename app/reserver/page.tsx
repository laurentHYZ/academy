import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Shell } from '@/components/chrome';
import { BookingForm } from '@/components/BookingForm';
import { currentUser } from '@/lib/auth';
import { q } from '@/lib/db';
import { money, range } from '@/lib/i18n';

export const dynamic = 'force-dynamic';

export default async function ReservePage({ searchParams }: { searchParams: Promise<{ cohort?: string }> }) {
  const { cohort } = await searchParams;
  if (!cohort) notFound();

  const { rows } = await q<{
    id: string; title: string; slug: string; price_cents: number; start_date: string;
    end_date: string; capacity: number; available: number; course_id: string;
  }>(
    `SELECT co.id, c.title_fr AS title, c.slug, co.price_cents,
            to_char(co.start_date, 'YYYY-MM-DD') AS start_date,
            to_char(co.end_date, 'YYYY-MM-DD') AS end_date,
            ca.capacity::int, ca.available::int, c.id AS course_id
       FROM cohorts co
       JOIN courses c ON c.id = co.course_id
       JOIN LATERAL cohort_availability(co.id) ca ON true
      WHERE co.id = $1`,
    [cohort],
  );
  const row = rows[0];
  if (!row) notFound();

  const user = await currentUser();

  return (
    <Shell lang="fr">
      <div className="detail">
        <Link className="back" href={`/formations/${row.slug}`}>← {row.title}</Link>
        <h1>Réserver</h1>
        <p className="summary">
          {row.title} — {range(row.start_date, row.end_date, 'fr')} · {row.available} places restantes ·
          {' '}{money(row.price_cents, 'fr')} par personne
        </p>
        <BookingForm
          cohortId={row.id}
          productType="cohort"
          unitCents={row.price_cents}
          seatsLeft={row.available}
          loggedIn={Boolean(user)}
          email={user?.email ?? null}
        />
      </div>
    </Shell>
  );
}
