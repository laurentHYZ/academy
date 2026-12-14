import Link from 'next/link';
import { redirect } from 'next/navigation';
import { Shell } from '@/components/chrome';
import { currentUser } from '@/lib/auth';
import { q } from '@/lib/db';
import { money, range } from '@/lib/i18n';

export const dynamic = 'force-dynamic';

export default async function AccountPage() {
  const user = await currentUser();
  if (!user) redirect('/connexion?next=/mon-compte');

  const orders = await q<{
    id: string; status: string; total_cents: number; created_at: Date; payment_method: string | null;
  }>(`SELECT id, status, total_cents, created_at, payment_method FROM orders
       WHERE buyer_user_id = $1 ORDER BY created_at DESC`, [user.id]);

  const enrollments = await q<{
    id: string; product_type: string; access_status: string; course: string | null;
    start_date: string | null; end_date: string | null; meeting_url: string | null;
    starts_at: Date | null; cohort_id: string | null;
  }>(
    `SELECT e.id, e.product_type, e.access_status, c.title_fr AS course,
            to_char(co.start_date, 'YYYY-MM-DD') AS start_date,
            to_char(co.end_date, 'YYYY-MM-DD') AS end_date,
            cb.meeting_url, cs.starts_at, e.cohort_id
       FROM enrollments e
       LEFT JOIN courses c ON c.id = e.course_id
       LEFT JOIN cohorts co ON co.id = e.cohort_id
       LEFT JOIN call_slots cs ON cs.id = e.call_slot_id
       LEFT JOIN call_bookings cb ON cb.slot_id = e.call_slot_id
      WHERE e.user_id = $1
      ORDER BY e.created_at DESC`,
    [user.id],
  );

  return (
    <Shell lang="fr">
      <div className="detail account">
        <div className="account-head">
          <div>
            <h1>Mon compte</h1>
            <p className="muted">{user.email}</p>
          </div>
          <form action="/api/auth/logout" method="post">
            <button className="cta ghost" type="submit">Se déconnecter</button>
          </form>
        </div>

        <h2>Mes formations</h2>
        {enrollments.rows.length === 0 && <p className="muted">Aucune inscription pour le moment.</p>}
        <ul className="sessions">
          {enrollments.rows.map((e) => (
            <li key={e.id}>
              <span>
                {e.course ?? 'Appel 1:1'}
                {e.start_date && ` — ${range(e.start_date, e.end_date ?? e.start_date, 'fr')}`}
                {e.starts_at && ` — ${new Date(e.starts_at).toLocaleString('fr-FR', { timeZone: 'Europe/Paris' })}`}
              </span>
              <span className="muted">{e.access_status === 'active' ? 'Confirmé' : e.access_status}</span>
            </li>
          ))}
        </ul>

        <h2>Commandes</h2>
        <ul className="sessions">
          {orders.rows.map((o) => (
            <li key={o.id}>
              <span>
                {o.id} · {new Date(o.created_at).toLocaleDateString('fr-FR')}
              </span>
              <span>
                <span className={`pill ${o.status}`}>{o.status}</span> {money(o.total_cents, 'fr')}
              </span>
            </li>
          ))}
          {orders.rows.length === 0 && <li>Aucune commande.</li>}
        </ul>

        <h2>Playbook</h2>
        <p className="muted">
          Les contenus écrits s’ouvrent ici après achat. <Link href="/#catalogue">Voir le catalogue</Link>.
        </p>
      </div>
    </Shell>
  );
}
