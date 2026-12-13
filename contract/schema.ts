import { z } from 'zod';
import type { Field, FieldMap } from './types';

/** Field descriptor -> zod validator, used by the route handlers. */
export function fieldToZod(f: Field): z.ZodTypeAny {
  let s: z.ZodTypeAny;
  switch (f.type) {
    case 'integer':
      s = z.number().int();
      if (f.min != null) s = (s as z.ZodNumber).min(f.min);
      if (f.max != null) s = (s as z.ZodNumber).max(f.max);
      break;
    case 'number':
      s = z.number();
      if (f.min != null) s = (s as z.ZodNumber).min(f.min);
      if (f.max != null) s = (s as z.ZodNumber).max(f.max);
      break;
    case 'boolean':
      s = z.boolean();
      break;
    case 'string[]':
      s = z.array(z.string());
      break;
    case 'string':
    default: {
      let str = z.string();
      if (f.min != null) str = str.min(f.min);
      if (f.max != null) str = str.max(f.max);
      if (f.format === 'email') str = str.email();
      if (f.format === 'uri') str = str.url();
      s = f.enum && f.enum.length > 0 ? z.enum(f.enum as [string, ...string[]]) : str;
      break;
    }
  }
  if (!f.required) s = s.optional();
  return s;
}

export function fieldsToZod(fields: FieldMap | undefined): z.ZodObject<Record<string, z.ZodTypeAny>> {
  const shape: Record<string, z.ZodTypeAny> = {};
  for (const [name, field] of Object.entries(fields ?? {})) shape[name] = fieldToZod(field);
  return z.object(shape).passthrough();
}

/** Field descriptor -> JSON Schema, used for OpenAPI and MCP tool inputs. */
export function fieldToJsonSchema(f: Field): Record<string, unknown> {
  const out: Record<string, unknown> = { description: f.description };
  if (f.type === 'string[]') {
    out.type = 'array';
    out.items = { type: 'string' };
  } else {
    out.type = f.type;
  }
  if (f.enum && f.enum.length > 0) out.enum = f.enum;
  if (f.min != null) out[f.type === 'string' ? 'minLength' : 'minimum'] = f.min;
  if (f.max != null) out[f.type === 'string' ? 'maxLength' : 'maximum'] = f.max;
  if (f.format) out.format = f.format;
  if (f.default !== undefined) out.default = f.default;
  if (f.example !== undefined) out.examples = [f.example];
  return out;
}

export function fieldsToJsonSchema(fields: FieldMap | undefined, opts: { required?: boolean } = {}) {
  const properties: Record<string, unknown> = {};
  const required: string[] = [];
  for (const [name, field] of Object.entries(fields ?? {})) {
    properties[name] = fieldToJsonSchema(field);
    if (field.required) required.push(name);
  }
  const schema: Record<string, unknown> = { type: 'object', properties };
  if (required.length > 0 && opts.required !== false) schema.required = required;
  return schema;
}

/** Trailing loose objects from a JSON body, e.g. { ok, ... } — no coercion. */
export function parseBody<T extends z.ZodObject<Record<string, z.ZodTypeAny>>>(
  schema: T,
  raw: unknown,
): { ok: true; value: z.infer<T> } | { ok: false; issues: string[] } {
  const parsed = schema.safeParse(raw ?? {});
  if (!parsed.success) {
    return {
      ok: false,
      issues: parsed.error.issues.map((i) => `${i.path.join('.') || '(body)'}: ${i.message}`),
    };
  }
  return { ok: true, value: parsed.data };
}
