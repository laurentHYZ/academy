# PLAN.md — review

Reviewed 13 Dec 2026 against `~/work/standup` (the code actually being reused), the live
Coolify setup, and French training/VAT rules. Ordered by what will bite hardest.

## Verdict

The shape is right: task-level ops, prices snapshotted on order lines, one contract generating
MCP + CLI, capability scopes. That is more disciplined than most API plans.

Two things are wrong as written: **the January date is not achievable at this scope**, and
**several invariants the plan says live in SQL have no SQL to live in**. Fix those before week 1.

---

## 1. Blockers (decide/fix before writing code)

**1.1 "First sale on 1 January" is a demo sale.** Stripe is test mode, so no money moves and no
invoice is legally issued. Call it what it is: a recorded demo. Otherwise the whole week-1
priority stack (invoice numbering, VAT evidence, receipts) is optimising for something that
cannot happen. Decide separately when live mode + real NDA (déclaration d'activité to DREETS)
lands — that is a legal act, not a config flag, and it is what makes "registered training
organisation" true rather than a persona.

**1.2 No quote storage.** `quote_order` has a 20-minute honour window and eval #11 requires
`quote_stale` after a price change, but the schema has no `quote` table and no price versioning.
A mutable `course.price_cents` gives you nothing to compare against. Needed:
`quote(id, owner_type, owner_id, payload_json, total_cents, catalog_version, expires_at)` plus
`catalog_version` bumped on any price/cohort edit. Without it, quote_stale is unimplementable and
the quote is just a display string.

**1.3 Idempotency is not concurrency-safe.** `idempotency(key, endpoint, request_hash,
response_json)` lets two simultaneous retries of the same key both execute, because nothing is
written until the response exists. That is the most likely path to a real double booking or a
double charge. Needed: `state(pending|completed)`, `locked_at`, `status_code`, unique on
`(key, endpoint, actor)`, and the request path is
`INSERT ... ON CONFLICT DO NOTHING RETURNING id` → if no row, return 409 `request_in_flight`;
if conflict on request_hash, 409 `idempotency_conflict`. Store only after the tx commits.

**1.4 Capacity has two sources of truth and no single function.** Paid `seat` rows and
`hold.seats` are summed by app code in more than one place (availability endpoint, checkout,
waitlist release). One plpgsql `reserve_seats(cohort_id, n, owner)` that locks the cohort row and
re-checks both, returns a code, and is called by every write path. Also: the availability sum must
filter `expires_at > now()`, not depend on the sweep having run — a dead cron must not freeze
inventory.

**1.5 Company invoices need real sequential numbering.** "Start with a generated PDF" is a
compliance liability in France: invoice numbers must be chronological and gapless, and a Postgres
sequence burns numbers on rollback. Either (a) use Stripe Invoicing from day one for
`invoice` orders — it gives you numbering, VAT fields and payment evidence for ~0 extra work — or
(b) keep a `invoice_counter` table locked with `SELECT ... FOR UPDATE` inside the order tx. Take
(a). Notes/custom PDF stays as a display copy.

---

## 2. Schema gaps

- **`lesson_progress` is missing** (§5 promises "playbook lessons with progress", §3 has no table).
- **No `webhook_event` table.** Stripe retries; dedupe on `event.id` before fulfilment or a
  retried `checkout.session.completed` fulfils twice.
- **No claim-link table.** Attendee claim links need `claim(token_hash, seat_id, email,
  expires_at, claimed_at)`; `seat` alone can't express an unclaimed, transferable invite.
- **Three representations of "someone has something"**: `seat`, `call_booking`, `enrollment`.
  `get_enrollment_status` returns an enrollment id while `assign_seat` takes a seat id and
  `book_call` returns a booking id. Agents will mix them up. Make `enrollment` the canonical
  handle returned by every write, with `seat_id`/`call_slot_id` as links.
- **`hold` has no limit column on `agent_client`** (only `rate_limit_per_min`), so
  `hold_limit_reached` has nothing to check. Add `max_concurrent_holds`, `max_seats_per_hold`.
- **`agent_client.secret_hash` must be nullable** — public clients (DCR + PKCE) have no secret.
- **`seat` needs `UNIQUE (order_id, attendee_email)`** for the idempotent assignment rule, and
  `call_slot.meeting_url` (the plan's open item), not a copy on each booking.
- **No `approved_at`/`approved_by` on `order`** despite `pending_approval` and an org admin gate.
- Pricing tier (590 € for 5+, 690 € for 1–4, 2–10 seats per company block) is prose only; it has
  to be an explicit rule in the quote function or 2-seat blocks silently get 590 €.

---

## 3. Agent surface

**3.1 `prompt_injection_suspected` is security theatre.** An API cannot detect injection in a
name field. Keep the code as a pattern-match heuristic if you want, but the actual control is the
one already listed: mark free text untrusted, truncate to 80 chars, never echo it back in writes.
Do not let a detector code stand in for that.

**3.2 OpenAPI "generated from route handlers" won't work as described.** App Router handlers
expose no schema. You need a `contract/` module (zod + zod-to-openapi) that handlers *and* the
generator import — schema-first, not extracted. Generate MCP tools and CLI commands from that
same registry, not by round-tripping through `openapi.json` (you lose per-error `fix` text and
the when-not-to-use guidance that is the whole point). Otherwise the CI drift gate compares three
artifacts that all derive from one file and proves nothing.

**3.3 Locale routing will eat the agent URLs.** FR default at `/fr` plus middleware rewriting
means `/openapi.json`, `/llms.txt`, `/.well-known/*`, `/mcp` must be excluded from the matcher.
Simplify: FR served at `/`, EN at `/en`, no root redirect. That removes the class of bug instead
of special-casing it.

**3.4 MCP must run on the Node runtime,** not edge (SDK + pg), and streamable HTTP behind Traefik
needs the session id header passed through untouched. Budget the OAuth bolt as stated — but the
fallback should be a **pre-issued bearer token per user**, not API keys pasted into clients
(that kills the install-and-go story and DCR exists precisely to avoid it).

**3.5 DPoP optional is fine, but `dpop_jkt` in the token row means you also need replay
protection** (`jti` cache) the moment you accept it, or it is decoration. Acceptable to defer;
say so explicitly in the plan.

---

## 4. Legal / operations

- **No retention or erasure section.** Orders are accounting records (10-year retention), so user
  deletion must anonymise, not cascade. Add: retention table, sub-processor list (Stripe, Brevo,
  Google, OVH/Coolify), DPO contact, and "no analytics" as an explicit choice.
- **Third-party personal data**: the employer types attendee emails. Needs a legal basis note and
  a privacy link in the claim email; the claim token must be transferable by the org admin.
- **CGV** must carry identity, prices, retraction notice + the L221-28 13° waiver wording, the
  consumer mediator (mandatory for B2C), and cancellation policy. "Extend the current privacy
  page" is not enough — CGV doesn't exist yet.
- **Brevo domain**: sender should be `blueocean.monster` or `mail.blueocean.monster`, not
  `apps.*` — DKIM/SPF records on `apps` would cover every app on the wildcard. DNS edits are on
  you (I have no OVH API keys here).
- **`academy-db` has no backup plan.** Nightly `pg_dump` off-host at minimum; Coolify's scheduled
  backups need an S3 target that doesn't exist yet.

---

## 5. Timeline

Week 2 as written is ~2x a real week: holds + waitlist + company flow + invoice + admin + OpenAPI +
MCP/OAuth + CLI/device flow/keychain + npm publish + 2 skills. OAuth is correctly flagged as slow;
the rest is under-counted, and payments/email/billing are 100% net-new — `standup` has no Stripe,
no mailer, no billing, and no `schema_migrations` table either (its schema is one idempotent SQL
string at boot; the plan's §2 claim is wrong — pick ordered migrations *or* the standup pattern,
don't describe one and mean the other).

Cut list to actually hit 1 January:
1. CLI + device flow + npm → week 4. It is the least differentiated surface and the most plumbing.
2. Waitlist → a `waitlist` table and an email, no UI.
3. DPoP, client metadata documents, preview envs.
4. Admin CSV export → SQL you run.
5. Company flow: card + Stripe Invoicing, drop org approval gate to v1.1 (it's a state machine
   nobody has tested).
Keep: catalogue, cohort pages, checkout, student area, holds, company block, OpenAPI +
llms.txt, MCP with one working client, both skills (markdown is cheap), 6 evals not 15, demo
recording.

Move the eval harness to **day 3**, not week 3: seed reset + deterministic tool-call assertions
(`names + args`, no LLM judge) for scenarios 1–4 and 13. If the harness lands last, the OAuth and
CLI work is unverified for two weeks and week 3 becomes debugging, not polish.

---

## 6. Access I need from you (all blockers, none of them mine to create)

| Need | For |
|---|---|
| Google Cloud console (add redirect URI on the santa/standup client) | Google sign-in on academy |
| Stripe test secret + webhook signing secret, and the Stripe account for test-mode Invoicing | checkout, invoices |
| Brevo API key + permission to add DKIM/SPF records in OVH | transactional mail |
| Decision: `~/work/academy` replaces the static page in place (git history keeps the old landing page for rollback) | deploy |
| Sender address (e.g. `hello@blueocean.monster`) | Brevo |

Say which of these you want done now and I'll start with the schema + contract + deploy skeleton,
which needs none of them except the Coolify app swap.
