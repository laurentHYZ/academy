'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';

export function DemoPayButton({ token, orderId }: { token: string; orderId: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const router = useRouter();

  async function pay() {
    setBusy(true);
    const res = await fetch(`/api/dev/pay?token=${encodeURIComponent(token)}`, { method: 'POST' });
    const json = await res.json();
    setBusy(false);
    if (!res.ok) {
      setError(json?.error ?? 'Paiement impossible');
      return;
    }
    router.push(`/paiement/retour?order=${orderId}`);
  }

  return (
    <>
      <button className="cta" onClick={pay} disabled={busy}>
        {busy ? 'Traitement…' : 'Simuler le paiement'}
      </button>
      {error && <p className="form-error">{error}</p>}
    </>
  );
}
