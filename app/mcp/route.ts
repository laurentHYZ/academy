import { ops, COMMON_WRITE_ERRORS, errorCatalogue } from '@/contract/ops';
import { fieldToJsonSchema } from '@/contract/schema';
import { actorFromRequest, hasScope } from '@/lib/actor';
import { BASE } from '@/lib/payments';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const PROTOCOL = '2025-06-18';

interface Rpc {
  jsonrpc: '2.0';
  id?: string | number | null;
  method: string;
  params?: Record<string, unknown>;
}

function toolDefs() {
  return ops.map((op) => {
    const props: Record<string, unknown> = {};
    const required: string[] = [];
    for (const [name, field] of Object.entries({ ...(op.pathParams ?? {}), ...(op.query ?? {}), ...(op.body ?? {}) })) {
      props[name] = fieldToJsonSchema(field);
      if (field.required) required.push(name);
    }
    return {
      name: op.id,
      title: op.summary,
      description: `${op.description}\n\nScope: ${op.scope}. ${op.write ? 'Write: send Idempotency-Key; ?dry_run=1 previews.' : 'Read only.'}\nReturns: ${op.returns}`,
      inputSchema: { type: 'object', properties: props, required, additionalProperties: false },
      annotations: { readOnlyHint: !op.write, destructiveHint: false, idempotentHint: op.write },
    };
  });
}

function errorPayload(code: string, status: number, extra: Record<string, unknown> = {}) {
  const known = (errorCatalogue as Record<string, { message_fr: string; message_en: string; fix: string }>)[code];
  return {
    error: {
      code,
      message_fr: known?.message_fr ?? '',
      message_en: known?.message_en ?? code,
      fix: known?.fix ?? 'Retry once, then report the request id.',
      status,
      ...extra,
    },
  };
}

async function callTool(name: string, args: Record<string, unknown>, authorization: string | null) {
  const op = ops.find((o) => o.id === name);
  if (!op) throw Object.assign(new Error('unknown_tool'), { status: 404 });

  let path = op.path;
  const query = new URLSearchParams();
  const body: Record<string, unknown> = {};

  for (const [key, value] of Object.entries(args)) {
    const placeholder = `{${key}}`;
    if (path.includes(placeholder)) {
      path = path.replace(placeholder, encodeURIComponent(String(value)));
      continue;
    }
    if (op.query && key in op.query) {
      query.set(key, String(value));
      continue;
    }
    if (op.body && key in op.body) {
      body[key] = value;
      continue;
    }
    // Unknown argument: refuse rather than silently ignore it.
    throw Object.assign(new Error(`unknown argument: ${key}`), { status: 422, code: 'invalid_body' });
  }

  const url = `${BASE}${path}${query.size > 0 ? `?${query.toString()}` : ''}`;
  const headers: Record<string, string> = { accept: 'application/json' };
  if (authorization) headers.authorization = authorization;
  if (op.write) {
    headers['content-type'] = 'application/json';
    headers['idempotency-key'] = `mcp-${crypto.randomUUID()}`;
  }

  const res = await fetch(url, {
    method: op.method,
    headers,
    body: op.method === 'POST' ? JSON.stringify(body) : undefined,
    cache: 'no-store',
  });
  const text = await res.text();
  let json: unknown = text;
  try {
    json = JSON.parse(text);
  } catch {
    /* keep text */
  }
  return { status: res.status, json };
}

export async function POST(request: Request) {
  let rpc: Rpc;
  try {
    rpc = (await request.json()) as Rpc;
  } catch {
    return Response.json({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }, { status: 400 });
  }

  const id = rpc.id ?? null;

  if (rpc.method === 'initialize') {
    return Response.json({
      jsonrpc: '2.0',
      id,
      result: {
        protocolVersion: PROTOCOL,
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: 'blue-ocean-academy', version: '0.2.0' },
        instructions:
          'Book AI training for a human. Never pay: create_checkout returns a URL for them. Prices come from quote_order only. Read /llms.txt for the short brief.',
      },
    });
  }

  if (rpc.method === 'notifications/initialized' || rpc.method === 'notifications/cancelled') {
    return new Response(null, { status: 202 });
  }

  if (rpc.method === 'ping') return Response.json({ jsonrpc: '2.0', id, result: {} });

  if (rpc.method === 'tools/list') {
    return Response.json({ jsonrpc: '2.0', id, result: { tools: toolDefs() } });
  }

  if (rpc.method === 'tools/call') {
    const params = (rpc.params ?? {}) as { name?: string; arguments?: Record<string, unknown> };
    const name = params.name ?? '';
    const args = params.arguments ?? {};

    const actor = await actorFromRequest(request);
    const op = ops.find((o) => o.id === name);
    if (!op) {
      return Response.json({
        jsonrpc: '2.0',
        id,
        result: { isError: true, content: [{ type: 'text', text: JSON.stringify(errorPayload('not_found', 404, { tool: name })) }] },
      });
    }
    if (op.scope !== 'public' && !actor) {
      return Response.json({
        jsonrpc: '2.0',
        id,
        result: {
          isError: true,
          content: [{
            type: 'text',
            text: JSON.stringify(errorPayload('unauthorized_scope', 401, { need_token: true })),
          }],
        },
      });
    }
    if (actor && !hasScope(actor, op.scope)) {
      return Response.json({
        jsonrpc: '2.0',
        id,
        result: { isError: true, content: [{ type: 'text', text: JSON.stringify(errorPayload('unauthorized_scope', 403, { scope: op.scope })) }] },
      });
    }

    try {
      const { status, json } = await callTool(name, args, request.headers.get('authorization'));
      return Response.json({
        jsonrpc: '2.0',
        id,
        result: {
          isError: status >= 400,
          content: [{ type: 'text', text: JSON.stringify(json) }],
        },
      });
    } catch (err) {
      const code = (err as { code?: string }).code;
      return Response.json({
        jsonrpc: '2.0',
        id,
        result: {
          isError: true,
          content: [{ type: 'text', text: JSON.stringify(errorPayload(code ?? 'internal_error', (err as { status?: number }).status ?? 500)) }],
        },
      });
    }
  }

  return Response.json({ jsonrpc: '2.0', id, error: { code: -32601, message: `Method not found: ${rpc.method}` } }, { status: 404 });
}

export function GET() {
  return Response.json(
    {
      name: 'blue-ocean-academy',
      transport: 'streamable-http',
      endpoint: '/mcp',
      protocolVersion: PROTOCOL,
      auth: { type: 'bearer', token_url: '/oauth/token', registration: '/oauth/register' },
      tools: ops.map((o) => o.id),
      common_errors: COMMON_WRITE_ERRORS,
    },
    { headers: { 'cache-control': 'no-store' } },
  );
}
