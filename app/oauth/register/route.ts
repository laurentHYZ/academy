import { randomBytes, randomUUID } from 'node:crypto';
import { q } from '@/lib/db';

export const dynamic = 'force-dynamic';

/** Dynamic client registration (RFC 7591) — public clients only, PKCE required. */
export async function POST(request: Request) {
  const body = (await request.json().catch(() => ({}))) as {
    client_name?: string;
    redirect_uris?: string[];
    grant_types?: string[];
  };

  const redirectUris = (body.redirect_uris ?? []).filter((u) => /^https?:\/\//.test(u) || u.startsWith('http://127.0.0.1') || u.startsWith('http://localhost'));
  if (redirectUris.length === 0) {
    return Response.json({ error: 'invalid_redirect_uri', error_description: 'At least one absolute redirect_uri is required.' }, { status: 400 });
  }

  const clientId = `mcp_${randomUUID().replace(/-/g, '').slice(0, 18)}`;
  const safeName = (body.client_name ?? 'MCP client').replace(/[^\w .@-]/g, '').slice(0, 60) || 'MCP client';

  await q(
    `INSERT INTO agent_clients (id, name, client_id, redirect_uris, trust_level, rate_limit_per_min,
                                max_concurrent_holds, max_seats_per_hold)
     VALUES ($1, $2, $3, $4, 'standard', 60, 2, 10)`,
    [`ac_${randomBytes(6).toString('hex')}`, safeName, clientId, redirectUris],
  );

  return Response.json(
    {
      client_id: clientId,
      client_name: safeName,
      redirect_uris: redirectUris,
      grant_types: ['authorization_code', 'refresh_token'],
      response_types: ['code'],
      token_endpoint_auth_method: 'none',
    },
    { status: 201 },
  );
}
