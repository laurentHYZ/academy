import { destroySession } from '@/lib/auth';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  await destroySession();
  if (!(request.headers.get('accept') ?? '').includes('application/json')) {
    return Response.redirect(new URL('/', request.url), 303);
  }
  return Response.json({ ok: true });
}
