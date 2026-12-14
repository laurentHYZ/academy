import { createHash, randomBytes } from 'node:crypto';
import { q } from './db';
import { currentUser, type User } from './auth';
import type { Scope } from '@/contract/types';

export interface Actor {
  key: string;           // stable identity for idempotency + audit
  type: 'user' | 'agent' | 'org';
  userId: string | null; // the human behind the actor
  clientId: string | null;
  scopes: Scope[];
  orgId: string | null;
  label: string;
}

const ALL: Scope[] = ['catalog:read', 'enroll:write', 'org:manage'];

function hashKey(raw: string): string {
  return createHash('sha256').update(raw).digest('hex');
}

/**
 * Credential order: Bearer API key -> Bearer agent access token -> session cookie.
 * Agents may hold a subset of scopes; a human session holds all of their own.
 */
export async function actorFromRequest(request: Request): Promise<Actor | null> {
  const header = request.headers.get('authorization');
  if (header?.startsWith('Bearer ')) {
    const raw = header.slice(7).trim();
    if (raw.startsWith('ak_')) {
      const { rows } = await q<{ id: string; scopes: string[] }>(
        `UPDATE api_keys SET last_used_at = now()
          WHERE key_hash = $1 AND revoked_at IS NULL
          RETURNING id, scopes`,
        [hashKey(raw)],
      );
      if (rows.length === 0) return null;
      return {
        key: `apikey:${rows[0].id}`,
        type: 'agent',
        userId: null,
        clientId: null,
        scopes: (rows[0].scopes ?? []) as Scope[],
        orgId: null,
        label: 'api key',
      };
    }
    const { rows } = await q<{ id: string; user_id: string; scopes: string[]; agent_client_id: string }>(
      `SELECT id, user_id, scopes, agent_client_id FROM agent_tokens
        WHERE access_token_hash = $1 AND revoked_at IS NULL AND expires_at > now()`,
      [hashKey(raw)],
    );
    if (rows.length === 0) return null;
    return {
      key: `agent:${rows[0].id}`,
      type: 'agent',
      userId: rows[0].user_id,
      clientId: rows[0].agent_client_id,
      scopes: (rows[0].scopes ?? []) as Scope[],
      orgId: null,
      label: 'oauth token',
    };
  }

  const user = await currentUser();
  if (!user) return null;
  return fromUser(user);
}

export function fromUser(user: User): Actor {
  return {
    key: `user:${user.id}`,
    type: user.role === 'owner' ? 'user' : user.role === 'org_admin' ? 'org' : 'user',
    userId: user.id,
    clientId: null,
    scopes: ALL,
    orgId: user.organization_id,
    label: user.email,
  };
}

export function hasScope(actor: Actor, needed: Scope): boolean {
  if (needed === 'public') return true;
  const rank: Record<Scope, number> = { public: 0, 'catalog:read': 1, 'enroll:write': 2, 'org:manage': 3 };
  return actor.scopes.some((s) => rank[s] >= rank[needed]);
}

/** Server-to-server key creation helper, used by the admin page and scripts. */
export function generateApiKey(): { raw: string; hash: string } {
  const raw = `ak_${randomBytes(24).toString('base64url')}`;
  return { raw, hash: hashKey(raw) };
}

export { hashKey };
