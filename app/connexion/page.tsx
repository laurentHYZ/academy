import Link from 'next/link';
import { Shell } from '@/components/chrome';
import { currentUser } from '@/lib/auth';
import { googleEnabled } from '@/lib/google';

export const dynamic = 'force-dynamic';

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string; error?: string }> }) {
  const { next = '/mon-compte', error } = await searchParams;
  const user = await currentUser();

  return (
    <Shell lang="fr">
      <div className="auth">
        <h1>Se connecter</h1>
        {user && <p className="muted">Déjà connecté·e comme {user.email}.</p>}
        {error && <p className="form-error">{error === 'bad_credentials' ? 'Email ou mot de passe incorrect.' : error}</p>}

        <form action="/api/auth/login" method="post" className="form-card">
          <input type="hidden" name="next" value={next} />
          <label>
            <span>Email</span>
            <input name="email" type="email" autoComplete="email" required />
          </label>
          <label>
            <span>Mot de passe</span>
            <input name="password" type="password" autoComplete="current-password" minLength={8} required />
          </label>
          <button className="cta" type="submit">Continuer</button>
        </form>

        {googleEnabled() && (
          <p className="alt-action">
            ou <a href={`/api/auth/google/start?next=${encodeURIComponent(next)}`}>continuer avec Google</a>
          </p>
        )}

        <p className="tiny">
          Pas de compte ? <Link href={`/inscription?next=${encodeURIComponent(next)}`}>Créer un compte</Link>
        </p>
      </div>
    </Shell>
  );
}
