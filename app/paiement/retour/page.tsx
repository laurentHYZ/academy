import Link from 'next/link';
import { Shell } from '@/components/chrome';
import { q } from '@/lib/db';
import { money } from '@/lib/i18n';

export const dynamic = 'force-dynamic';

export default async function ReturnPage({ searchParams }: { searchParams: Promise<{ order?: string; session_id?: string }> }) {
  const { order: orderId, session_id: sessionId } = await searchParams;

  const { rows } = await q<{ id: string; status: string; total_cents: number; label: string | null }>(
    orderId
      ? `SELECT o.id, o.status, o.total_cents,
                (SELECT string_agg(label, ' + ') FROM order_lines WHERE order_id = o.id) AS label
           FROM orders o WHERE o.id = $1`
      : `SELECT o.id, o.status, o.total_cents,
                (SELECT string_agg(label, ' + ') FROM order_lines WHERE order_id = o.id) AS label
           FROM orders o WHERE o.stripe_session_id = $1`,
    [orderId ?? sessionId ?? ''],
  );
  const order = rows[0];

  return (
    <Shell lang="fr">
      <div className="detail pay">
        <span className="kicker">Paiement</span>
        <h1>{order?.status === 'paid' ? 'C’est confirmé' : 'Traitement en cours'}</h1>
        {order ? (
          <>
            <p className="summary">{order.label}</p>
            <p className="total-big">{money(order.total_cents, 'fr')}</p>
            <p className="muted">
              {order.status === 'paid'
                ? `Commande ${order.id} payée. Vos accès sont actifs dans votre compte.`
                : `Commande ${order.id} — statut ${order.status}. La confirmation arrive par email.`}
            </p>
            <p>
              <Link className="cta" href="/mon-compte">Voir mon compte</Link>
            </p>
          </>
        ) : (
          <p className="muted">Commande introuvable. Si vous venez de payer, la confirmation arrive par email.</p>
        )}
      </div>
    </Shell>
  );
}
