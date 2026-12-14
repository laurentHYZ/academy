import { randomBytes, randomUUID, scrypt as _scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { cookies } from 'next/headers';
import { q } from './db';

const scrypt = promisify(_scrypt) as (p: string, s: Buffer, n: number) => Promise<Buffer>;

export const COOKIE = 'academy_session';
const SESSION_DAYS = 30;

export interface User {
  id: string;
  email: string;
  name: string;
  role: 'student' | 'org_admin' | 'owner';
  organization_id: string | null;
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const hash = await scrypt(password, salt, 64);
  return `scrypt$${salt.toString('hex')}$${hash.toString('hex')}`;
}

export async function verifyPassword(password: string, stored: string | null): Promise<boolean> {
  if (!stored) return false;
  const [scheme, saltHex, hashHex] = stored.split('$');
  if (scheme !== 'scrypt' || !saltHex || !hashHex) return false;
  const hash = await scrypt(password, Buffer.from(saltHex, 'hex'), 64);
  const expected = Buffer.from(hashHex, 'hex');
  return hash.length === expected.length && timingSafeEqual(hash, expected);
}

export function newId(prefix: string): string {
  return `${prefix}_${randomUUID().replace(/-/g, '').slice(0, 20)}`;
}

export async function createSession(userId: string): Promise<void> {
  const token = randomBytes(32).toString('base64url');
  const expires = new Date(Date.now() + SESSION_DAYS * 86_400_000);
  await q('INSERT INTO sessions (token, user_id, expires_at) VALUES ($1, $2, $3)', [token, userId, expires]);
  const jar = await cookies();
  jar.set(COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    expires,
  });
}

export async function destroySession(): Promise<void> {
  const jar = await cookies();
  const token = jar.get(COOKIE)?.value;
  if (token) await q('DELETE FROM sessions WHERE token = $1', [token]);
  jar.delete(COOKIE);
}

export async function currentUser(): Promise<User | null> {
  const jar = await cookies();
  const token = jar.get(COOKIE)?.value;
  if (!token) return null;
  const { rows } = await q<User>(
    `SELECT u.id, u.email, u.name, u.role, u.organization_id
       FROM sessions s JOIN users u ON u.id = s.user_id
      WHERE s.token = $1 AND s.expires_at > now()`,
    [token],
  );
  return rows[0] ?? null;
}

export async function requireUser(): Promise<User> {
  const user = await currentUser();
  if (!user) throw Object.assign(new Error('unauthorized'), { status: 401 });
  return user;
}

export async function signup(email: string, name: string, password: string): Promise<User> {
  const normalized = email.trim().toLowerCase();
  const { rows: existing } = await q('SELECT id FROM users WHERE lower(email) = $1', [normalized]);
  if (existing.length > 0) throw Object.assign(new Error('email_taken'), { status: 409 });

  const id = newId('usr');
  const hash = await hashPassword(password);
  const { rows } = await q<User>(
    `INSERT INTO users (id, email, name, password_hash) VALUES ($1, $2, $3, $4)
     RETURNING id, email, name, role, organization_id`,
    [id, normalized, name.trim() || normalized.split('@')[0], hash],
  );
  return rows[0];
}

export async function login(email: string, password: string): Promise<User> {
  const { rows } = await q<User & { password_hash: string | null }>(
    'SELECT id, email, name, role, organization_id, password_hash FROM users WHERE lower(email) = $1',
    [email.trim().toLowerCase()],
  );
  const user = rows[0];
  if (!user || !(await verifyPassword(password, user.password_hash))) {
    throw Object.assign(new Error('bad_credentials'), { status: 401 });
  }
  return user;
}
