'use client';

import { useState } from 'react';

export function CompanyForm({ cohortId, unitCents, seatsLeft, hasOrg }: {
  cohortId: string;
  unitCents: number;
  seatsLeft: number;
  hasOrg: boolean;
}) {
  const [seats, setSeats] = useState(Math.min(5, seatsLeft));
  const [emails, setEmails] = useState('');
  const [method, setMethod] = useState<'card' | 'invoice'>('card');
  const [status, setStatus] = useState<'idle' | 'working' | 'error' | 'pending'>('idle');
  const [message, setMessage] = useState<string | null>(null);

  const unit = seats >= 5 ? 59000 : unitCents;
  const total = unit * seats;

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setStatus('working');
    setMessage(null);
    try {
      const attendee_emails = emails.split(/[\s,;]+/).map((e) => e.trim()).filter(Boolean);
      const quote = await fetch('/quotes', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ product_type: 'company_block', ref_id: cohortId, seats, lang: 'fr' }),
      }).then((r) => r.json());
      if (!quote.quote) throw new Error(quote.error?.message_fr ?? 'Devis impossible');

      const hold = await fetch('/holds', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ cohort_id: cohortId, seats, quote_id: quote.quote.id }),
      }).then((r) => r.json());
      if (!hold.hold) throw new Error(hold.error?.message_fr ?? 'Réservation impossible');

      const checkout = await fetch('/checkouts', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          hold_id: hold.hold.id,
          quote_id: quote.quote.id,
          payment_method: method,
          attendee_emails,
        }),
      }).then((r) => r.json());

      if (checkout.status === 'pending_approval') {
        setStatus('pending');
        setMessage(`Commande ${checkout.order_id} en attente de validation par ${checkout.approver_email ?? 'l’organisation'}.`);
        return;
      }
      if (!checkout.checkout_url) throw new Error(checkout.error?.message_fr ?? 'Paiement impossible');
      window.location.href = checkout.checkout_url;
    } catch (err) {
      setStatus('error');
      setMessage((err as Error).message);
    }
  }

  return (
    <form onSubmit={submit} className="form-card">
      <label>
        <span>Places (2 à 10)</span>
        <input type="number" min={2} max={Math.min(10, seatsLeft)} value={seats}
               onChange={(e) => setSeats(Math.max(2, Math.min(10, Number(e.target.value) || 2)))} />
      </label>
      <label>
        <span>Emails des participants (un par ligne)</span>
        <textarea rows={5} value={emails} onChange={(e) => setEmails(e.target.value)}
                  placeholder={'alice@exemple.fr\nbob@exemple.fr'} />
      </label>
      <fieldset className="radios">
        <label>
          <input type="radio" name="method" checked={method === 'card'} onChange={() => setMethod('card')} />
          <span>Carte bancaire</span>
        </label>
        <label>
          <input type="radio" name="method" checked={method === 'invoice'} onChange={() => setMethod('invoice')} disabled={!hasOrg} />
          <span>Facture à l’organisation {hasOrg ? '' : '(profil entreprise requis)'}</span>
        </label>
      </fieldset>
      <p className="total">
        Total <strong>{new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 }).format(total / 100)}</strong>
        <span className="vat-inline">{seats >= 5 ? '590 € par place' : '690 € par place'} · TVA non applicable</span>
      </p>
      <button className="cta" type="submit" disabled={status === 'working'}>
        {status === 'working' ? 'Préparation…' : method === 'invoice' ? 'Demander une facture' : 'Réserver et payer'}
      </button>
      {message && <p className={status === 'error' ? 'form-error' : 'form-ok'}>{message}</p>}
    </form>
  );
}
