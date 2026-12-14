import { Shell } from '@/components/chrome';

export const dynamic = 'force-dynamic';

export const metadata = { title: 'Mentions légales' };

export default function LegalPage() {
  return (
    <Shell lang="fr">
      <article className="detail legal">
        <h1>Mentions légales</h1>
        <p className="muted">Dernière mise à jour : 14 décembre 2026.</p>

        <h2>Éditeur</h2>
        <p>
          Blue Ocean Academy — organisme de formation. Siège : France.
          Contact : via le formulaire du site. Numéro de déclaration d’activité : en cours
          d’enregistrement auprès de la DREETS.
        </p>

        <h2>Hébergement</h2>
        <p>Infrastructure OVHcloud, hébergement des données en France et dans l’Union européenne.</p>

        <h2>Nature du site</h2>
        <p>
          Ce site est une démonstration fonctionnelle. Les prix, sessions et contenus sont réels
          dans leur structure mais les paiements sont exécutés en mode test : aucun montant n’est
          prélevé.
        </p>

        <h2>TVA</h2>
        <p>TVA non applicable, article 261-4-4° du Code général des impôts (formation professionnelle).</p>
      </article>
    </Shell>
  );
}
