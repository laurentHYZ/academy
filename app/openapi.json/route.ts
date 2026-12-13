import { buildOpenApi } from '@/contract/openapi';

export const dynamic = 'force-dynamic';

export function GET() {
  return Response.json(buildOpenApi(), {
    headers: { 'cache-control': 'public, max-age=60', 'access-control-allow-origin': '*' },
  });
}
