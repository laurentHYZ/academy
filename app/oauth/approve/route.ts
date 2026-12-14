import { randomBytes } from 'node:crypto';
import { currentUser } from '@/lib/auth';
import { q } from '@/lib/db';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  const form = await request.formData();
  const clientId = String(form.get('client_id') ?? '');
  const redirectUri = String(form.get('redirect_uri') ?? '');
  const state = form.get('state') ? String(form.get('state')) : null;
  const challenge = String(form.get('code_challenge') ?? '');
  const method = String(form.get('code_challenge_method') ?? 'S256');
  const scope = String(form.get('scope') ?? 'catalog:read');

  const user = await currentUser();
  if (!user) return Response.redirect(new URL('/connexion', request.url), 303);

  const { rows } = await q<{ id: string; redirect_uris: string[] }>(
    'SELECT id, redirect_uris FROM agent_clients WHERE client_id = $1',
    [clientId],
  );
  const client = rows[0];
  if (!client || !client.redirect_uris.includes(redirectUri) || method !== 'S256' || challenge.length < 20) {
    return Response.json({ error: 'invalid_request' }, { status: 400 });
  }

  const code = randomBytes(24).toString('base64url');
  await q(
    `INSERT INTO oauth_codes (code, agent_client_id, user_id, redirect_uri, scopes, code_challenge,
                              code_challenge_method, expires_at)
     VALUES ($1, $2, $3, $4, $5, $6, 'S256', now() + interval '5 minutes')`,
    [code, client.id, user.id, redirectUri, scope.split(' ').filter(Boolean), challenge],
  );

  const target = new URL(redirectUri);
  target.searchParams.set('code', code);
  if (state) target.searchParams.set('state', state);
  return Response.redirect(target, 303);
}
