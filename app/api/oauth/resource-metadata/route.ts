import { BASE } from '@/lib/payments';

export const dynamic = 'force-dynamic';

export function GET() {
  return Response.json(
    {
      resource: `${BASE}/mcp`,
      authorization_servers: [BASE],
      scopes_supported: ['catalog:read', 'enroll:write', 'org:manage'],
      bearer_methods_supported: ['header'],
      resource_name: 'Blue Ocean Academy MCP',
    },
    { headers: { 'cache-control': 'public, max-age=3600' } },
  );
}
