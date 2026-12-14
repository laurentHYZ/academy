import { notFound } from 'next/navigation';
import { Shell } from '@/components/chrome';

export const dynamic = 'force-dynamic';

export default async function ClaimPage({ params, searchParams }: {
  params: Promise<{ token: string }>;
  searchParams: Promise<{ error?: string }>;
}) {
  const { token } = await params;
  const { error } = await searchParams;
  if (!token) notFound();

  return (
    <Shell lang="fr">
      <div className="auth">
        <span className="kicker">Invitation</span>
        <h1>Activez votre place</h1>
        <p className="muted">
          Votre organisation vous a inscrit·e à une formation. Créez votre accès pour confirmer
          votre place et recevoir les informations pratiques.
        </p>
        {error && <p className="form-error">{error === 'password' ? 'Mot de passe trop court (8 caractères).' : 'Lien expiré ou invalide.'}</p>}

        <form action={`/api/claim/${token}`} method="post" className="form-card">
          <label>
            <span>Votre nom</span>
            <input name="name" type="text" required />
          </label>
          <label>
            <span>Mot de passe</span>
            <input name="password" type="password" minLength={8} required />
          </label>
          <button className="cta" type="submit">Confirmer ma place</button>
        </form>
      </div>
    </Shell>
  );
}
