import { q } from './db';
import { newId } from './auth';

const BREVO_URL = 'https://api.brevo.com/v3/smtp/email';

export const emailEnabled = (): boolean => Boolean(process.env.BREVO_API_KEY);

/**
 * Transactional mail. Without BREVO_API_KEY nothing is sent and the row is stamped
 * 'queued' — the demo still shows exactly what would have gone out.
 */
export async function sendEmail(input: {
  to: string;
  template: string;
  subject: string;
  text: string;
  orderId?: string | null;
}): Promise<void> {
  const id = newId('eml');
  let status: 'sent' | 'failed' | 'queued' = 'queued';
  let providerId: string | null = null;

  if (emailEnabled()) {
    try {
      const res = await fetch(BREVO_URL, {
        method: 'POST',
        headers: {
          'api-key': process.env.BREVO_API_KEY as string,
          'content-type': 'application/json',
          accept: 'application/json',
        },
        body: JSON.stringify({
          sender: {
            name: process.env.MAIL_FROM_NAME ?? 'Blue Ocean Academy',
            email: process.env.MAIL_FROM ?? 'bonjour@blueocean.monster',
          },
          to: [{ email: input.to }],
          subject: input.subject,
          textContent: input.text,
        }),
      });
      const json = (await res.json().catch(() => ({}))) as { messageId?: string };
      status = res.ok ? 'sent' : 'failed';
      providerId = json.messageId ?? null;
    } catch {
      status = 'failed';
    }
  }

  await q(
    `INSERT INTO email_log (id, to_email, template, order_id, provider_id, status, sent_at, body, subject)
     VALUES ($1, $2, $3, $4, $5, $6, CASE WHEN $6 = 'sent' THEN now() ELSE NULL END, $7, $8)`,
    [id, input.to, input.template, input.orderId ?? null, providerId, status, input.text, input.subject],
  );
}

export const templates = {
  receipt: (name: string, label: string, total: string, orderId: string) => ({
    subject: `Votre inscription — ${label}`,
    text: `Bonjour ${name},\n\nPaiement reçu pour : ${label} (${total}).\nCommande ${orderId}.\n\nÀ bientôt,\nBlue Ocean Academy`,
  }),
  invite: (company: string, course: string, link: string) => ({
    subject: `Vous êtes invité(e) à une formation`,
    text: `${company} vous a inscrit(e) à « ${course} ».\n\nConfirmez votre place : ${link}\n\nBlue Ocean Academy`,
  }),
  claim: (link: string) => ({
    subject: 'Confirmez votre place',
    text: `Activez votre accès : ${link}`,
  }),
};
