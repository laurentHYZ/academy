import { notFound } from 'next/navigation';
import { Shell } from '@/components/chrome';
import { DemoPayButton } from '@/components/DemoPayButton';
import { q } from '@/lib/db';
import { money } from '@/lib/i18n';
import { stripeEnabled } from '@/lib/payments';

export const dynamic = 'force-dynamic';

export default async function DemoPaymentPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (stripeEnabled()) notFound();

  const { rows } = await q<{ id: string; status: string; total_cents: number; label: string | null }>(
    `SELECT o.id, o.status, o.total_cents,
            (SELECT string_agg(label, ' + ') FROM order_lines WHERE order_id = o.id) AS label
       FROM orders o WHERE o.stripe_session_id = $1`,
    [`demo_${token}`],
  );
  const order = rows[0];
  if (!order) notFound();

  return (
    <Shell lang="fr">
      <div className="detail pay">
        <span className="kicker">Mode démonstration</span>
        <h1>Paiement</h1>
        <p className="summary">{order.label}</p>
        <p className="total-big">{money(order.total_cents, 'fr')}</p>
        <p className="vat">TVA non applicable, art. 261-4-4° CGI.</p>

        {order.status === 'paid' ? (
          <p className="notice-box">Cette commande est déjà payée.</p>
        ) : (
          <>
            <div className="demo-warning">
              Aucun paiement réel n’a lieu. Ce bouton déclenche exactement le même traitement
              qu’un webhook Stripe — places, accès et emails compris.
            </div>
            <DemoPayButton token={token} orderId={order.id} />
          </>
        )}
      </div>
    </Shell>
  );
}
