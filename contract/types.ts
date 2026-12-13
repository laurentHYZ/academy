// The single contract. OpenAPI, MCP tool schemas and CLI commands are all derived
// from this file — nothing is hand-written twice, so they cannot drift.

export type FieldType = 'string' | 'integer' | 'number' | 'boolean' | 'string[]';

export interface Field {
  type: FieldType;
  description: string;
  required?: boolean;
  enum?: string[];
  min?: number;
  max?: number;
  default?: string | number | boolean;
  example?: string | number | boolean;
  format?: 'date' | 'date-time' | 'email' | 'uri';
}

export type FieldMap = Record<string, Field>;

export interface OpError {
  code: string;
  status: number;
  message_fr: string;
  message_en: string;
  /** What the caller should do next. Written for a model, not a human. */
  fix: string;
}

export type Scope = 'public' | 'catalog:read' | 'enroll:write' | 'org:manage';

export interface Op {
  id: string;
  method: 'GET' | 'POST';
  path: string;
  scope: Scope;
  write: boolean;
  tag: 'catalog' | 'booking' | 'seats';
  summary: string;
  /** Model-facing: when to use, when not to. */
  description: string;
  pathParams?: FieldMap;
  query?: FieldMap;
  body?: FieldMap;
  returns: string;
  errors: OpError[];
}

export const SCOPE_ORDER: Scope[] = ['catalog:read', 'enroll:write', 'org:manage'];

export function scopesSatisfy(granted: string[], needed: Scope): boolean {
  if (needed === 'public') return true;
  if (granted.includes(needed)) return true;
  // org:manage implies enroll:write implies catalog:read
  const rank = (s: Scope) => SCOPE_ORDER.indexOf(s);
  return granted.some((g) => rank(g as Scope) >= rank(needed) && rank(g as Scope) >= 0);
}
