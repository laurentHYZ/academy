import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { Shell } from '@/components/chrome';
import { currentUser } from '@/lib/auth';
import { q } from '@/lib/db';
import { generateApiKey } from '@/lib/actor';
import { markOrderPaid } from '@/lib/fulfill';
import { money } from '@/lib/i18n';

export const dynamic = 'force-dynamic';

function isOwner(email: string | undefined, role: string | undefined): boolean {
  const allow = (process.env.OWNER_EMAILS ?? '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
  return role === 'owner' || (email ? allow.includes(email.toLowerCase()) : false);
}

export default async function AdminPage() {
  const user = await currentUser();
  if (!user) redirect('/connexion?next=/admin');
  if (!isOwner(user.email, user.role)) {
    return (
      <Shell lang="fr">
        <div className="detail"><h1>Admin</h1><p className="muted">Réservé au propriétaire.</p></div>
      </Shell>
    );
  }

  const orders = await q<{
    id: string; status: string; total_cents: number; created_at: Date;
    payment_method: string | null; buyer: string | null; seats: string;
  }>(
    `SELECT o.id, o.status, o.total_cents, o.created_at, o.payment_method,
            u.email AS buyer,
            COALESCE((SELECT sum(seats)::text FROM order_lines WHERE order_id = o.id), '0') AS seats
       FROM orders o LEFT JOIN users u ON u.id = o.buyer_user_id
      ORDER BY o.created_at DESC LIMIT 50`,
  );

  const seats = await q<{ id: string; cohort_id: string; status: string; attendee_email: string | null; order_id: string }>(
    `SELECT id, cohort_id, status, attendee_email, order_id FROM seats ORDER BY created_at DESC LIMIT 50`,
  );

  const keys = await q<{ id: string; name: string; created_at: Date; last_used_at: Date | null }>(
    `SELECT id, name, created_at, last_used_at FROM api_keys WHERE revoked_at IS NULL ORDER BY created_at DESC`,
  );

  const outbox = await q<{ id: string; to_email: string; template: string; subject: string | null; body: string | null; status: string; created_at: Date }>(
    `SELECT id, to_email, template, subject, body, status, created_at FROM email_log ORDER BY created_at DESC LIMIT 20`,
  );

  async function approveOrder(formData: FormData) {
    'use server';
    const me = await currentUser();
    if (!isOwner(me?.email, me?.role)) return;
    const orderId = String(formData.get('order_id') ?? '');
    if (orderId) await markOrderPaid(orderId);
    revalidatePath('/admin');
  }

  async function createKey(formData: FormData) {
    'use server';
    const me = await currentUser();
    if (!isOwner(me?.email, me?.role)) return;
    const name = String(formData.get('name') ?? 'agent').slice(0, 60);
    const { raw, hash } = generateApiKey();
    await q(
      `INSERT INTO api_keys (id, name, key_hash, scopes) VALUES ($1, $2, $3, $4)`,
      [`key_${Date.now()}`, name, hash, ['catalog:read', 'enroll:write', 'org:manage']],
    );
    redirect(`/admin?new_key=${encodeURIComponent(raw)}`);
  }

  return (
    <Shell lang="fr">
      <div className="detail admin">
        <h1>Admin</h1>
        <p className="muted">{user.email} · commandes, places, clés API.</p>

        <h2>Commandes</h2>
        <ul className="sessions">
          {orders.rows.map((o) => (
            <li key={o.id}>
              <span>
                {o.id} · {o.buyer ?? '—'} · {new Date(o.created_at).toLocaleDateString('fr-FR')}
              </span>
              <span>
                <span className={`pill ${o.status}`}>{o.status}</span> {money(o.total_cents, 'fr')} · {o.seats} place(s)
                {o.status === 'pending_approval' && (
                  <form action={approveOrder} style={{ display: 'inline', marginLeft: 10 }}>
                    <input type="hidden" name="order_id" value={o.id} />
                    <button className="cta tiny" type="submit">Valider le paiement</button>
                  </form>
                )}
              </span>
            </li>
          ))}
          {orders.rows.length === 0 && <li>Aucune commande.</li>}
        </ul>

        <h2>Places</h2>
        <ul className="sessions">
          {seats.rows.map((s) => (
            <li key={s.id}>
              <span>{s.id} · {s.cohort_id}</span>
              <span>
                <span className={`pill ${s.status}`}>{s.status}</span> {s.attendee_email ?? '—'}
              </span>
            </li>
          ))}
        </ul>

        <h2>Clés API</h2>
        <ul className="sessions">
          {keys.rows.map((k) => (
            <li key={k.id}>
              <span>{k.name}</span>
              <span className="muted">{k.last_used_at ? `utilisée ${new Date(k.last_used_at).toLocaleDateString('fr-FR')}` : 'jamais utilisée'}</span>
            </li>
          ))}
        </ul>
        <form action={createKey} className="form-card inline">
          <label>
            <span>Nouvelle clé (pour un client MCP)</span>
            <input name="name" defaultValue="claude" />
          </label>
          <button className="cta" type="submit">Créer</button>
        </form>

        <h2>Emails (outbox)</h2>
        <p className="tiny">
          Sans Brevo configuré, rien n’est envoyé : le message est conservé ici, lien d’invitation compris.
        </p>
        <ul className="outbox">
          {outbox.rows.map((m) => (
            <li key={m.id}>
              <details>
                <summary>
                  {m.to_email} · {m.template} · <span className={`pill ${m.status}`}>{m.status}</span>
                </summary>
                <p className="outbox-subject">{m.subject}</p>
                <pre>{m.body}</pre>
              </details>
            </li>
          ))}
          {outbox.rows.length === 0 && <li className="muted">Aucun email.</li>}
        </ul>
      </div>
    </Shell>
  );
}
