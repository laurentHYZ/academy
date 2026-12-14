import { createHash, randomBytes } from 'node:crypto';
import { q } from '@/lib/db';
import { newId } from '@/lib/auth';

export const dynamic = 'force-dynamic';

const sha256 = (v: string) => createHash('sha256').update(v).digest();
const b64url = (buf: Buffer) => buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

async function readParams(request: Request): Promise<Record<string, string>> {
  const type = request.headers.get('content-type') ?? '';
  if (type.includes('application/json')) {
    return (await request.json().catch(() => ({}))) as Record<string, string>;
  }
  const form = await request.formData().catch(() => null);
  return form ? Object.fromEntries([...form.entries()].map(([k, v]) => [k, String(v)])) : {};
}

function tokenResponse(access: string, refresh: string, scope: string) {
  return Response.json(
    {
      access_token: access,
      token_type: 'Bearer',
      expires_in: 900,
      refresh_token: refresh,
      scope,
    },
    { headers: { 'cache-control': 'no-store', pragma: 'no-cache' } },
  );
}

export async function POST(request: Request) {
  const params = await readParams(request);
  const grant = params.grant_type;

  if (grant === 'authorization_code') {
    const { rows } = await q<{
      code: string; agent_client_id: string; user_id: string; redirect_uri: string;
      scopes: string[]; code_challenge: string; used_at: Date | null; expires_at: Date; client_id: string;
    }>(
      `SELECT c.*, ac.client_id FROM oauth_codes c
         JOIN agent_clients ac ON ac.id = c.agent_client_id
        WHERE c.code = $1`,
      [params.code ?? ''],
    );
    const code = rows[0];
    if (!code || code.used_at || new Date(code.expires_at).getTime() < Date.now()) {
      return Response.json({ error: 'invalid_grant', error_description: 'Code expired or already used.' }, { status: 400 });
    }
    if (code.client_id !== params.client_id || code.redirect_uri !== params.redirect_uri) {
      return Response.json({ error: 'invalid_grant', error_description: 'client_id or redirect_uri mismatch.' }, { status: 400 });
    }
    const verifier = params.code_verifier ?? '';
    if (b64url(sha256(verifier)) !== code.code_challenge) {
      return Response.json({ error: 'invalid_grant', error_description: 'PKCE verification failed.' }, { status: 400 });
    }

    const access = `at_${randomBytes(32).toString('base64url')}`;
    const refresh = `rt_${randomBytes(32).toString('base64url')}`;
    const hash = (v: string) => createHash('sha256').update(v).digest('hex');

    await q('UPDATE oauth_codes SET used_at = now() WHERE code = $1', [code.code]);
    await q(
      `INSERT INTO agent_tokens (id, agent_client_id, user_id, access_token_hash, refresh_token_hash,
                                 scopes, expires_at)
       VALUES ($1, $2, $3, $4, $5, $6, now() + interval '15 minutes')`,
      [newId('tok'), code.agent_client_id, code.user_id, hash(access), hash(refresh), code.scopes],
    );

    return tokenResponse(access, refresh, code.scopes.join(' '));
  }

  if (grant === 'refresh_token') {
    const hash = (v: string) => createHash('sha256').update(v).digest('hex');
    const { rows } = await q<{ id: string; user_id: string; agent_client_id: string; scopes: string[]; expires_at: Date }>(
      `SELECT id, user_id, agent_client_id, scopes, expires_at FROM agent_tokens
        WHERE refresh_token_hash = $1 AND revoked_at IS NULL`,
      [hash(params.refresh_token ?? '')],
    );
    const existing = rows[0];
    if (!existing || new Date(existing.expires_at).getTime() < Date.now() - 30 * 86_400_000) {
      return Response.json({ error: 'invalid_grant' }, { status: 400 });
    }

    const access = `at_${randomBytes(32).toString('base64url')}`;
    const refresh = `rt_${randomBytes(32).toString('base64url')}`;
    await q(
      `INSERT INTO agent_tokens (id, agent_client_id, user_id, access_token_hash, refresh_token_hash,
                                 scopes, expires_at)
       VALUES ($1, $2, $3, $4, $5, $6, now() + interval '15 minutes')`,
      [newId('tok'), existing.agent_client_id, existing.user_id, hash(access), hash(refresh), existing.scopes],
    );
    await q('UPDATE agent_tokens SET revoked_at = now() WHERE id = $1', [existing.id]).catch(() => {});

    return tokenResponse(access, refresh, existing.scopes.join(' '));
  }

  return Response.json({ error: 'unsupported_grant_type' }, { status: 400 });
}
