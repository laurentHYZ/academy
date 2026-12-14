'use client';

import { useState } from 'react';

interface Props {
  cohortId: string;
  productType: 'cohort' | 'company_block';
  unitCents: number;
  seatsLeft: number;
  loggedIn: boolean;
  email?: string | null;
}

export function BookingForm({ cohortId, productType, unitCents, seatsLeft, loggedIn, email }: Props) {
  const [seats, setSeats] = useState(productType === 'company_block' ? Math.min(5, seatsLeft) : 1);
  const [emails, setEmails] = useState('');
  const [consent, setConsent] = useState(false);
  const [status, setStatus] = useState<'idle' | 'working' | 'error'>('idle');
  const [message, setMessage] = useState<string | null>(null);

  const unit = productType === 'company_block' && seats >= 5 ? 59000 : unitCents;
  const total = unit * seats;

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setStatus('working');
    setMessage(null);
    const key = () => crypto.randomUUID();

    try {
      const attendeeEmails = emails
        .split(/[\s,;]+/)
        .map((e) => e.trim())
        .filter(Boolean);

      const quoteRes = await fetch('/quotes', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'idempotency-key': key() },
        body: JSON.stringify({ product_type: productType, ref_id: cohortId, seats, lang: 'fr' }),
      });
      const quoteJson = await quoteRes.json();
      if (!quoteRes.ok) throw Object.assign(new Error(quoteJson?.error?.message_fr ?? 'Devis impossible'), { fix: quoteJson?.error?.fix });

      const holdRes = await fetch('/holds', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'idempotency-key': key() },
        body: JSON.stringify({ cohort_id: cohortId, seats, quote_id: quoteJson.quote.id }),
      });
      const holdJson = await holdRes.json();
      if (!holdRes.ok) throw new Error(holdJson?.error?.message_fr ?? 'Réservation impossible');

      const checkoutRes = await fetch('/checkouts', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'idempotency-key': key() },
        body: JSON.stringify({
          hold_id: holdJson.hold.id,
          quote_id: quoteJson.quote.id,
          payment_method: 'card',
          attendee_emails: attendeeEmails,
          consent_withdrawal_waiver: consent,
        }),
      });
      const checkoutJson = await checkoutRes.json();
      if (!checkoutRes.ok) throw new Error(checkoutJson?.error?.message_fr ?? 'Paiement impossible');
      if (!checkoutJson.checkout_url) throw new Error('Aucun lien de paiement retourné');

      window.location.href = checkoutJson.checkout_url;
    } catch (err) {
      setStatus('error');
      setMessage((err as Error).message);
    }
  }

  if (!loggedIn) {
    const next = `/reserver?cohort=${cohortId}`;
    return (
      <div className="notice-box">
        <p>Connectez-vous pour réserver vos places.</p>
        <p>
          <a className="cta" href={`/connexion?next=${encodeURIComponent(next)}`}>Se connecter</a>{' '}
          <a className="cta ghost" href={`/inscription?next=${encodeURIComponent(next)}`}>Créer un compte</a>
        </p>
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="form-card">
      <label>
        <span>Nombre de places</span>
        <input
          type="number"
          min={productType === 'company_block' ? 2 : 1}
          max={Math.min(10, seatsLeft)}
          value={seats}
          onChange={(e) => setSeats(Math.max(1, Math.min(10, Number(e.target.value) || 1)))}
        />
      </label>

      {productType === 'company_block' && (
        <label>
          <span>Emails des participants (un par ligne, facultatif)</span>
          <textarea
            rows={4}
            value={emails}
            onChange={(e) => setEmails(e.target.value)}
            placeholder={'alice@exemple.fr\nbob@exemple.fr'}
          />
        </label>
      )}

      <label className="checkbox">
        <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
        <span>J’accepte l’accès immédiat et je renonce au droit de rétractation de 14 jours.</span>
      </label>

      <p className="total">
        Total <strong>{new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 }).format(total / 100)}</strong>{' '}
        <span className="vat-inline">TVA non applicable, art. 261-4-4° CGI</span>
      </p>

      <button className="cta" type="submit" disabled={status === 'working'}>
        {status === 'working' ? 'Préparation du paiement…' : 'Réserver et payer'}
      </button>
      {message && <p className="form-error">{message}</p>}
      <p className="tiny">
        Places bloquées 20 minutes pendant le paiement. Connecté·e comme {email}.
      </p>
    </form>
  );
}
