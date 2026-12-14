import { randomBytes } from 'node:crypto';
import { cookies } from 'next/headers';
import { googleAuthUrl, googleEnabled } from '@/lib/google';
import { BASE } from '@/lib/payments';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  if (!googleEnabled()) {
    return Response.redirect(new URL('/connexion?error=google_not_configured', BASE), 303);
  }
  const url = new URL(request.url);
  const next = url.searchParams.get('next') ?? '/mon-compte';
  const state = randomBytes(16).toString('base64url');
  const jar = await cookies();
  jar.set('academy_oauth_state', `${state}|${next}`, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: 600,
  });
  return Response.redirect(googleAuthUrl(BASE, state), 303);
}
