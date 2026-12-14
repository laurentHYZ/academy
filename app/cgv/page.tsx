import { Shell } from '@/components/chrome';

export const dynamic = 'force-dynamic';

export const metadata = { title: 'Conditions générales de vente' };

export default function TermsPage() {
  return (
    <Shell lang="fr">
      <article className="detail legal">
        <h1>Conditions générales de vente</h1>
        <p className="muted">Version du 14 décembre 2026.</p>

        <h2>1. Objet</h2>
        <p>
          Blue Ocean Academy vend des actions de formation professionnelle continue : cohortes de
          deux demi-journées, appels individuels de 90 minutes et accès à un playbook numérique.
        </p>

        <h2>2. Prix</h2>
        <p>
          Les prix sont affichés en euros, TVA non applicable (art. 261-4-4° CGI). Une place de
          cohorte est à 690 € ; à partir de 5 places sur une même cohorte, 590 € par place,
          facturées à l’organisation. Un appel de 90 minutes est à 190 €. Le playbook est à 149 €.
        </p>

        <h2>3. Commande et paiement</h2>
        <p>
          La commande est ferme après paiement. Les places sont réservées 20 minutes pendant le
          paiement ; passé ce délai elles sont remises en vente. Les commandes par facture sont
          payables à 30 jours et doivent être validées par l’organisation avant leur traitement.
        </p>

        <h2>4. Rétractation</h2>
        <p>
          Pour les consommateurs, le délai de rétractation est de 14 jours à compter de la
          commande. Pour les contenus numériques (playbook), l’accès immédiat entraîne la
          renonciation expresse à ce droit, conformément à l’article L221-28 13° du Code de la
          consommation ; ce consentement est recueilli avant le paiement.
        </p>

        <h2>5. Annulation et report</h2>
        <p>
          Une place peut être annulée ou transférée à une autre personne jusqu’à 7 jours avant la
          session, sans frais. En deçà, l’avoir est émis au nom de l’organisation.
        </p>

        <h2>6. Médiation</h2>
        <p>
          En cas de litige, le consommateur peut recourir gratuitement à un médiateur de la
          consommation ; les coordonnées sont communiquées sur demande.
        </p>

        <h2>7. Droit applicable</h2>
        <p>Droit français. Les tribunaux compétents sont ceux du ressort du siège de l’éditeur.</p>
      </article>
    </Shell>
  );
}
