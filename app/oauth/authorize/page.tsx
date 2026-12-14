import Link from 'next/link';
import { redirect } from 'next/navigation';
import { Shell } from '@/components/chrome';
import { currentUser } from '@/lib/auth';
import { q } from '@/lib/db';

export const dynamic = 'force-dynamic';

interface Params {
  client_id?: string; redirect_uri?: string; response_type?: string;
  scope?: string; state?: string; code_challenge?: string; code_challenge_method?: string;
}

export default async function AuthorizePage({ searchParams }: { searchParams: Promise<Params> }) {
  const p = await searchParams;
  const user = await currentUser();

  const { rows } = await q<{ name: string; redirect_uris: string[] }>(
    'SELECT name, redirect_uris FROM agent_clients WHERE client_id = $1',
    [p.client_id ?? ''],
  );
  const client = rows[0];

  if (!client || !p.redirect_uri || !client.redirect_uris.includes(p.redirect_uri)) {
    return (
      <Shell lang="fr">
        <div className="auth">
          <h1>Demande invalide</h1>
          <p className="muted">Client inconnu ou URL de retour non déclarée. Enregistrez à nouveau le client, puis recommencez.</p>
        </div>
      </Shell>
    );
  }

  if (!user) {
    const back = `/oauth/authorize?${new URLSearchParams(p as Record<string, string>).toString()}`;
    redirect(`/connexion?next=${encodeURIComponent(back)}`);
  }

  const scopes = (p.scope ?? 'catalog:read').split(' ').filter(Boolean);

  return (
    <Shell lang="fr">
      <div className="auth">
        <span className="kicker">Connexion d’un agent</span>
        <h1>Autoriser « {client.name} »</h1>
        <p className="muted">
          Cette application demande l’accès à votre compte Blue Ocean Academy avec les portées
          suivantes. Elle ne pourra jamais payer à votre place.
        </p>
        <ul className="scope-list">
          {scopes.map((s) => (
            <li key={s}>
              <strong>{s}</strong>{' '}
              {s === 'catalog:read' && '— lire le catalogue et les devis'}
              {s === 'enroll:write' && '— réserver des places et créer des liens de paiement'}
              {s === 'org:manage' && '— attribuer, transférer et annuler des places d’entreprise'}
            </li>
          ))}
        </ul>
        <form action="/oauth/approve" method="post" className="form-card">
          {(['client_id', 'redirect_uri', 'state', 'code_challenge', 'code_challenge_method'] as const).map((k) =>
            p[k] ? <input key={k} type="hidden" name={k} value={p[k] as string} /> : null,
          )}
          <input type="hidden" name="scope" value={scopes.join(' ')} />
          <button className="cta" type="submit">Autoriser</button>
          <p className="tiny">
            Connecté·e comme {user.email}. <Link href="/mon-compte">Changer de compte</Link>
          </p>
        </form>
      </div>
    </Shell>
  );
}
