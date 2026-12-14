import { cookies } from 'next/headers';
import { q } from '@/lib/db';
import { createSession, newId } from '@/lib/auth';
import { googleExchange } from '@/lib/google';
import { BASE } from '@/lib/payments';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const url = new URL(request.url);
  const code = url.searchParams.get('code');
  const state = url.searchParams.get('state');
  const jar = await cookies();
  const stored = jar.get('academy_oauth_state')?.value ?? '';
  const [expected, next] = stored.split('|');

  if (!code || !state || state !== expected) {
    return Response.redirect(new URL('/connexion?error=oauth_state', BASE), 303);
  }
  jar.delete('academy_oauth_state');

  try {
    const profile = await googleExchange(code, BASE);
    const { rows } = await q<{ id: string }>('SELECT id FROM users WHERE google_sub = $1 OR lower(email) = lower($2)', [
      profile.sub,
      profile.email,
    ]);

    let userId: string;
    if (rows[0]) {
      userId = rows[0].id;
      await q('UPDATE users SET google_sub = $2 WHERE id = $1 AND google_sub IS NULL', [userId, profile.sub]);
    } else {
      userId = newId('usr');
      await q(
        `INSERT INTO users (id, email, name, google_sub) VALUES ($1, $2, $3, $4)`,
        [userId, profile.email.toLowerCase(), profile.name, profile.sub],
      );
    }
    await createSession(userId);
    return Response.redirect(new URL(next && next.startsWith('/') ? next : '/mon-compte', BASE), 303);
  } catch {
    return Response.redirect(new URL('/connexion?error=google_failed', BASE), 303);
  }
}
