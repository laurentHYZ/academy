#!/usr/bin/env node
/**
 * train — CLI for Blue Ocean Academy.
 *
 * Commands and flags are generated from contract/tools.json, the same artifact the
 * MCP server and the OpenAPI spec come from. Nothing here is hand-listed twice.
 *
 * Auth: TRAIN_TOKEN (an API key or an OAuth access token), or ~/.config/train/token.
 */
import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';

const BASE = process.env.TRAIN_BASE ?? 'https://academy.apps.blueocean.monster';
const HERE = path.dirname(new URL(import.meta.url).pathname);
// Installed package: tools.json sits next to the script. Repo checkout: it is one level up.
const SPEC_PATH = [
  path.join(HERE, 'tools.json'),
  path.join(HERE, '..', 'contract', 'tools.json'),
].find((p) => existsSync(p)) ?? path.join(HERE, 'tools.json');

const EXIT = { ok: 0, usage: 2, auth: 3, conflict: 4, server: 5 };

function token() {
  if (process.env.TRAIN_TOKEN) return process.env.TRAIN_TOKEN;
  try {
    return readFileSync(path.join(homedir(), '.config', 'train', 'token'), 'utf8').trim();
  } catch {
    return null;
  }
}

function tools() {
  return JSON.parse(readFileSync(SPEC_PATH, 'utf8'));
}

const COMMANDS = {
  search: 'search_offerings',
  availability: 'get_cohort_availability',
  calls: 'list_call_slots',
  quote: 'quote_order',
  hold: 'hold_seats',
  checkout: 'create_checkout',
  'book-call': 'book_call',
  assign: 'assign_seat',
  status: 'get_enrollment_status',
  seat: 'cancel_or_transfer_seat',
};

function usage(code = 0) {
  const lines = [
    'train — Blue Ocean Academy',
    '',
    'Usage: train <command> [--flag value ...] [--json] [--dry-run]',
    '',
    'Commands:',
    ...Object.entries(COMMANDS).map(([cmd, tool]) => `  ${cmd.padEnd(12)} ${tool}`),
    '',
    'Examples:',
    '  train search --q agents --lang fr',
    '  train availability --id coh_jan',
    '  train quote --product_type cohort --ref_id coh_jan --seats 2',
    '  train hold --cohort_id coh_jan --seats 2 --quote_id q_... --dry-run',
    '  train checkout --hold_id hold_... --quote_id q_... --attendee_emails a@x.fr,b@x.fr',
    '  train seat --id seat_... --action transfer --to_email zoe@x.fr',
    '',
    'Env: TRAIN_TOKEN (API key or OAuth token), TRAIN_BASE (default production).',
    'Exit codes: 0 ok, 2 usage, 3 auth, 4 conflict, 5 server.',
  ];
  console.log(lines.join('\n'));
  process.exit(code);
}

function parse(argv) {
  const out = { flags: {}, json: false, dryRun: false };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--json') { out.json = true; continue; }
    if (arg === '--dry-run') { out.dryRun = true; continue; }
    if (arg === '--yes') { out.flags.yes = true; continue; }
    if (arg === '--help' || arg === '-h') usage(0);
    if (!arg.startsWith('--')) { out.flags._positional = arg; continue; }
    const eq = arg.indexOf('=');
    if (eq !== -1) {
      out.flags[arg.slice(2, eq)] = arg.slice(eq + 1);
    } else {
      const value = argv[i + 1];
      if (value === undefined || value.startsWith('--')) {
        out.flags[arg.slice(2)] = true;
      } else {
        out.flags[arg.slice(2)] = value;
        i += 1;
      }
    }
  }
  return out;
}

function coerce(value) {
  if (typeof value !== 'string') return value;
  if (/^-?\d+$/.test(value)) return Number(value);
  if (value === 'true') return true;
  if (value === 'false') return false;
  if (value.includes(',')) return value.split(',').map((s) => s.trim()).filter(Boolean);
  return value;
}

async function call(tool, args, { dryRun } = {}) {
  const def = tools().find((t) => t.name === tool);
  if (!def) throw Object.assign(new Error(`unknown tool ${tool}`), { exit: EXIT.usage });

  const headers = { accept: 'application/json' };
  const tok = token();
  if (tok) headers.authorization = `Bearer ${tok}`;
  if (def.write) {
    headers['content-type'] = 'application/json';
    headers['idempotency-key'] = args._idempotency_key ?? crypto.randomUUID();
  }
  delete args._idempotency_key;

  let bodyPath = def.path;
  const query = new URLSearchParams();
  const body = {};
  for (const [k, v] of Object.entries(args)) {
    if (k === '_positional' || k === 'yes') continue;
    const placeholder = `{${k}}`;
    if (bodyPath.includes(placeholder)) bodyPath = bodyPath.replace(placeholder, encodeURIComponent(String(v)));
    else if (def.method === 'GET') query.set(k, String(v));
    else body[k] = v;
  }
  if (dryRun) query.set('dry_run', '1');

  const url = `${BASE}${bodyPath}${query.size ? `?${query}` : ''}`;
  const res = await fetch(url, {
    method: def.method,
    headers,
    body: def.method === 'POST' ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json;
  try { json = JSON.parse(text); } catch { json = { raw: text }; }
  return { res, json };
}

function exitFor(res) {
  if (res.ok) return EXIT.ok;
  if (res.status === 401 || res.status === 403) return EXIT.auth;
  if (res.status === 409 || res.status === 410 || res.status === 402) return EXIT.conflict;
  if (res.status >= 500) return EXIT.server;
  return EXIT.usage;
}

function print(json, wantsJson) {
  if (wantsJson) { console.log(JSON.stringify(json, null, 2)); return; }
  const err = json.error;
  if (err) {
    console.error(`✗ ${err.code}: ${err.message_fr ?? err.message_en}`);
    if (err.fix) console.error(`  → ${err.fix}`);
    if (err.next_cohort_id) console.error(`  next cohort: ${err.next_cohort_id}`);
    return;
  }
  console.log(JSON.stringify(json, null, 2));
}

const argv = process.argv.slice(2);
if (argv.length === 0) usage();
const command = argv[0];
if (command === 'help' || command === '--help') usage(0);

if (command === 'whoami') {
  const tok = token();
  console.log(tok ? `token: ${tok.slice(0, 6)}… (${tok.length} chars)` : 'no token — set TRAIN_TOKEN');
  process.exit(tok ? 0 : EXIT.auth);
}

const tool = COMMANDS[command];
if (!tool) { console.error(`unknown command: ${command}`); usage(EXIT.usage); }

const { flags, json: wantsJson, dryRun } = parse(argv.slice(1));

if (dryRun && !tools().find((t) => t.name === tool)?.write) {
  console.error('--dry-run only applies to writes');
  process.exit(EXIT.usage);
}

// seat cancel|transfer <id>  → action derived from a positional or --action
if (tool === 'cancel_or_transfer_seat') {
  if (!flags.action) flags.action = flags._positional ?? 'cancel';
}

if (!token()) {
  console.error('✗ no token. Export TRAIN_TOKEN with an API key from /admin, or run `train whoami`.');
  process.exit(EXIT.auth);
}

const args = Object.fromEntries(Object.entries(flags).map(([k, v]) => [k, coerce(v)]));

call(tool, args, { dryRun })
  .then(({ res, json }) => {
    print(json, wantsJson);
    process.exit(exitFor(res));
  })
  .catch((err) => {
    console.error(`✗ ${err.message}`);
    process.exit(err.exit ?? EXIT.server);
  });
