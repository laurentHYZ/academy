import { randomUUID } from 'node:crypto';
import { ops } from '@/contract/ops';
import { fieldsToZod, parseBody } from '@/contract/schema';
import { actorFromRequest, hasScope, type Actor } from './actor';
import { apiError, errorResponse, okJson } from './errors';
import { claimIdempotency, completeIdempotency, releaseIdempotency } from './idempotency';
import { writeAudit } from './fulfill';

export interface Ctx {
  actor: Actor;
  body: Record<string, unknown>;
  query: URLSearchParams;
  dryRun: boolean;
  requestId: string;
  idempotencyKey: string | null;
  ip: string | null;
  request: Request;
}

type Result = { status?: number; body: unknown; headers?: Record<string, string> };

/**
 * One wrapper for all ten operations: credential -> scope -> validation ->
 * idempotency lock -> handler -> stored response. Handlers never re-implement any
 * of that, which is why the spec and the runtime cannot diverge.
 */
export async function handleOp(
  opId: string,
  request: Request,
  fn: (ctx: Ctx) => Promise<Result>,
): Promise<Response> {
  const op = ops.find((o) => o.id === opId);
  if (!op) return errorResponse(new Error(`unknown op ${opId}`));

  const requestId = randomUUID();
  const url = new URL(request.url);
  const dryRun = op.write && ['1', 'true'].includes(url.searchParams.get('dry_run') ?? '');
  const idempotencyKey = request.headers.get('idempotency-key');

  let actor: Actor | null = null;
  let claimedKey: string | null = null;

  try {
    actor = await actorFromRequest(request);

    if (op.scope !== 'public') {
      if (!actor) throw apiError('unauthorized_scope', { need_token: true });
      if (!hasScope(actor, op.scope)) throw apiError('unauthorized_scope', { scope: op.scope });
    }

    let body: Record<string, unknown> = {};
    if (op.body) {
      const raw = await request.json().catch(() => null);
      const parsed = parseBody(fieldsToZod(op.body), raw);
      if (!parsed.ok) throw apiError('invalid_body', { issues: parsed.issues });
      body = parsed.value as Record<string, unknown>;
    }

    if (op.write && actor) {
      const claim = await claimIdempotency(idempotencyKey, op.id, actor.key, body);
      if (claim.conflict) {
        return okJson(
          { error: { code: 'idempotency_conflict', message_fr: 'Clé d’idempotence réutilisée avec un autre contenu.', message_en: 'Same Idempotency-Key, different body.', fix: 'Use a new key for a new request, or repeat the exact original request.' } },
          { status: 409, headers: { 'x-request-id': requestId } },
        );
      }
      if (claim.replayed && claim.response) {
        return okJson(claim.response.body, {
          status: claim.response.status,
          headers: { 'x-request-id': requestId, 'idempotency-replayed': 'true' },
        });
      }
      if (idempotencyKey) claimedKey = idempotencyKey;
    }

    const ctx: Ctx = {
      actor: actor as Actor,
      body,
      query: url.searchParams,
      dryRun,
      requestId,
      idempotencyKey,
      ip: request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? null,
      request,
    };

    const result = await fn(ctx);
    const payload = dryRun ? { dry_run: true, ...(result.body as object) } : result.body;
    const status = result.status ?? 200;

    if (op.write && actor && claimedKey && !dryRun) {
      await completeIdempotency(claimedKey, op.id, actor.key, status, result.body);
      await writeAudit({
        actor,
        action: op.id,
        targetType: 'request',
        requestId,
        ip: ctx.ip,
        amountCents: typeof (result.body as Record<string, unknown>)?.total_cents === 'number'
          ? ((result.body as Record<string, unknown>).total_cents as number)
          : undefined,
      });
    }

    return okJson(payload, {
      status,
      headers: { 'x-request-id': requestId, ...(result.headers ?? {}) },
    });
  } catch (err) {
    if (claimedKey && actor) await releaseIdempotency(claimedKey, op.id, actor.key);
    return errorResponse(err, requestId);
  }
}

export function readOp(opId: string, request: Request, fn: (ctx: Ctx) => Promise<Result>): Promise<Response> {
  return handleOp(opId, request, fn);
}
