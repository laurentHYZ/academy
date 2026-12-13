import { errorCatalogue } from '@/contract/ops';

type Code = keyof typeof errorCatalogue;

export class ApiError extends Error {
  constructor(
    public code: string,
    public status: number,
    public extra: Record<string, unknown> = {},
    public messageFr: string,
    public messageEn: string,
    public fix: string,
  ) {
    super(messageEn);
  }
}

export function apiError(code: string, extra: Record<string, unknown> = {}): ApiError {
  const known = (errorCatalogue as Record<string, { status: number; message_fr: string; message_en: string; fix: string }>)[code];
  if (!known) {
    return new ApiError(code, 500, extra, 'Erreur interne.', 'Internal error.', 'Retry once, then report the request id.');
  }
  return new ApiError(code, known.status, extra, known.message_fr, known.message_en, known.fix);
}

export function errorResponse(err: unknown, requestId?: string): Response {
  if (err instanceof ApiError) {
    return Response.json(
      { error: { code: err.code, message_fr: err.messageFr, message_en: err.messageEn, fix: err.fix, ...err.extra } },
      { status: err.status, headers: requestId ? { 'x-request-id': requestId } : undefined },
    );
  }
  console.error('[api] unhandled', err);
  return Response.json(
    { error: { code: 'internal_error', message_fr: 'Erreur interne.', message_en: 'Internal error.', fix: 'Retry once, then report the request id.' } },
    { status: 500, headers: requestId ? { 'x-request-id': requestId } : undefined },
  );
}

export function okJson(data: unknown, init: ResponseInit = {}): Response {
  return Response.json(data, {
    ...init,
    headers: { 'content-type': 'application/json', ...(init.headers ?? {}) },
  });
}

export type { Code };
