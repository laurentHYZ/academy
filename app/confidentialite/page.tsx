import { Shell } from '@/components/chrome';

export const dynamic = 'force-dynamic';

export const metadata = { title: 'Politique de confidentialité' };

export default function PrivacyPage() {
  return (
    <Shell lang="fr">
      <article className="detail legal">
        <h1>Politique de confidentialité</h1>
        <p className="muted">Dernière mise à jour : 14 décembre 2026.</p>

        <h2>Données collectées</h2>
        <p>
          Compte : nom, email, mot de passe haché (scrypt) ou identifiant Google. Commande :
          coordonnées de facturation, places, participants. Technique : adresse IP au moment du
          consentement et journaux d’audit des opérations sensibles.
        </p>

        <h2>Finalités et bases légales</h2>
        <p>
          Exécution du contrat de formation, obligation comptable (conservation des factures
          10 ans), intérêt légitime pour la sécurité des comptes. Aucune prospection sans
          consentement.
        </p>

        <h2>Sous-traitants</h2>
        <p>
          Paiement : Stripe. Emails transactionnels : Brevo. Hébergement : OVHcloud / Coolify.
          Authentification : Google (facultative). Chacun est lié par un accord de sous-traitance.
        </p>

        <h2>Durées</h2>
        <p>
          Compte : jusqu’à suppression. Commandes et factures : 10 ans. Journaux d’audit : 12 mois.
          Jetons d’invitation : 14 jours.
        </p>

        <h2>Vos droits</h2>
        <p>
          Accès, rectification, effacement, portabilité, opposition. L’effacement d’un compte
          client anonymise les données non comptables ; les factures sont conservées sous forme
          pseudonymisée. Demande via le contact du site.
        </p>

        <h2>Cookies</h2>
        <p>
          Un cookie de session strictement nécessaire (httponly, secure, 30 jours). Aucun outil de
          mesure d’audience, aucun cookie publicitaire.
        </p>
      </article>
    </Shell>
  );
}
