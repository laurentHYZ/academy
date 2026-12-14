import { createSession, login, signup } from './auth';
import { errorResponse, okJson } from './errors';

export async function readBody(request: Request): Promise<Record<string, string>> {
  const type = request.headers.get('content-type') ?? '';
  if (type.includes('application/json')) {
    return (await request.json().catch(() => ({}))) as Record<string, string>;
  }
  const form = await request.formData().catch(() => null);
  return form ? Object.fromEntries([...form.entries()].map(([k, v]) => [k, String(v)])) : {};
}

export async function handleAuth(request: Request, mode: 'login' | 'signup'): Promise<Response> {
  const wantsJson = (request.headers.get('accept') ?? '').includes('application/json');
  try {
    const body = await readBody(request);
    const email = body.email ?? '';
    const password = body.password ?? '';
    if (!email.includes('@') || password.length < 8) {
      return errorResponse(Object.assign(new Error('invalid'), { code: 'invalid_body' }));
    }
    const user = mode === 'signup'
      ? await signup(email, body.name ?? '', password)
      : await login(email, password);
    await createSession(user.id);

    if (!wantsJson) {
      const next = body.next && body.next.startsWith('/') ? body.next : '/mon-compte';
      return Response.redirect(new URL(next, request.url), 303);
    }
    return okJson({ user: { id: user.id, email: user.email, name: user.name, role: user.role } });
  } catch (err) {
    const code = (err as { message?: string }).message;
    if (!wantsJson) {
      const target = new URL(mode === 'signup' ? '/inscription' : '/connexion', request.url);
      target.searchParams.set('error', code === 'email_taken' ? 'email_taken' : 'bad_credentials');
      return Response.redirect(target, 303);
    }
    if (code === 'email_taken') {
      return okJson({ error: { code, message_en: 'Email already used.', fix: 'Sign in instead.' } }, { status: 409 });
    }
    return okJson({ error: { code: 'bad_credentials', message_en: 'Wrong email or password.', fix: 'Try again.' } }, { status: 401 });
  }
}
