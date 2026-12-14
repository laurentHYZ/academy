import { BASE } from '@/lib/payments';

export const dynamic = 'force-dynamic';

export function GET() {
  return Response.json(
    {
      issuer: BASE,
      authorization_endpoint: `${BASE}/oauth/authorize`,
      token_endpoint: `${BASE}/oauth/token`,
      registration_endpoint: `${BASE}/oauth/register`,
      scopes_supported: ['catalog:read', 'enroll:write', 'org:manage'],
      response_types_supported: ['code'],
      grant_types_supported: ['authorization_code', 'refresh_token'],
      code_challenge_methods_supported: ['S256'],
      token_endpoint_auth_methods_supported: ['none', 'client_secret_post'],
      resource_indicators_supported: true,
    },
    { headers: { 'cache-control': 'public, max-age=3600' } },
  );
}
