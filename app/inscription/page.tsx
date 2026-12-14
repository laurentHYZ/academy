import Link from 'next/link';
import { Shell } from '@/components/chrome';
import { googleEnabled } from '@/lib/google';

export const dynamic = 'force-dynamic';

export default async function SignupPage({ searchParams }: { searchParams: Promise<{ next?: string; error?: string }> }) {
  const { next = '/mon-compte', error } = await searchParams;

  return (
    <Shell lang="fr">
      <div className="auth">
        <h1>Créer un compte</h1>
        {error === 'email_taken' && <p className="form-error">Cet email a déjà un compte.</p>}

        <form action="/api/auth/signup" method="post" className="form-card">
          <input type="hidden" name="next" value={next} />
          <label>
            <span>Nom</span>
            <input name="name" type="text" autoComplete="name" required />
          </label>
          <label>
            <span>Email</span>
            <input name="email" type="email" autoComplete="email" required />
          </label>
          <label>
            <span>Mot de passe (8 caractères minimum)</span>
            <input name="password" type="password" autoComplete="new-password" minLength={8} required />
          </label>
          <button className="cta" type="submit">Créer mon compte</button>
        </form>

        {googleEnabled() && (
          <p className="alt-action">
            ou <a href={`/api/auth/google/start?next=${encodeURIComponent(next)}`}>continuer avec Google</a>
          </p>
        )}

        <p className="tiny">
          Déjà inscrit ? <Link href={`/connexion?next=${encodeURIComponent(next)}`}>Se connecter</Link>
        </p>
      </div>
    </Shell>
  );
}
