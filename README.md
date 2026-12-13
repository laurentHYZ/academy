# Blue Ocean Academy

Training platform: French-first catalogue, cohort booking, company blocks, 1:1 calls
and a complete agent surface (OpenAPI + MCP + CLI) generated from one contract.

**Live:** https://academy.apps.blueocean.monster

## Shape

```
app/            Next.js 15 App Router — / (FR), /en, /formations/[slug]
  openapi.json  spec built from contract/
  llms.txt      short agent context
  offerings     GET  public catalogue
  cohorts/[id]  GET  exact availability
  call-slots    GET  open 1:1 slots
  api/health    GET  db + migration state
contract/       single source of truth
  types.ts      Field/Op descriptors
  schema.ts     descriptor -> zod (handlers) + JSON Schema (OpenAPI, MCP)
  ops.ts        the 10 operations, model-facing descriptions, error catalogue
  openapi.ts    spec builder
  openapi.json  committed artifact (npm run contract:dump)
  tools.json    committed MCP/CLI artifact
lib/            pool, migration runner, db helper, catalogue queries, i18n
migrations/     ordered SQL, applied at boot under an advisory lock
```

Nothing hand-writes the spec: `contract/ops.ts` feeds OpenAPI, the MCP tool list and
the CLI. `npm run contract:dump -- --check` fails CI when a committed artifact drifts.

## Local

```bash
npm ci
# needs a Postgres; any dev database works
export DATABASE_URL=postgres://user:pass@127.0.0.1:5432/academy_dev
npm run migrate     # or just start the app, migrations run on first query
npm run dev
```

Health: `curl localhost:3000/api/health`

## Migrations

`migrations/NNNN_name.sql`, sorted by filename, applied once inside a transaction and
recorded in `schema_migrations` with a checksum. An edited applied file is a hard error —
add a new migration instead. Concurrent boots serialise on `pg_advisory_lock`.

## Deploy

Dockerfile multi-stage, standalone output, port 3000, health `GET /api/health`.
Coolify application `academy` (project Blue Ocean), Postgres `academy-db` on the
internal network, `DATABASE_URL` + `PG_POOL_MAX` as runtime env.

The previous static landing page lives in git history (`3cd366c`); check it out to
roll back.
