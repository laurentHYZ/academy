# Blue Ocean Academy — agent-ready training platform

**Status:** plan v2, demo scope with full agent surface
**Target:** first sale on 1 January (test-mode Stripe, demo persona)
**Home:** `https://academy.apps.blueocean.monster` (replaces the current static academy page)

---

## 0. Locked decisions

| # | Decision | Value |
|---|---|---|
| 1 | Legal persona | Demo: registered training organisation (NDA on invoices, VAT exemption "art. 261-4-4° CGI"). No Qualiopi, no OPCO in v1. |
| 2 | First products | Cohort seats + 1:1 calls. Digital playbook as third catalogue item (written content in-app, no video host). |
| 3 | Agent layer | In v1: OpenAPI, MCP (OAuth 2.1 + PKCE), CLI, skills, llms.txt. |
| 4 | First buyers | Companies (5-seat blocks), individuals second. |
| 5 | Domain | Merge into `academy.apps.blueocean.monster`; the static page is replaced. |
| 6 | Stack | Next.js 15 App Router + Postgres (`pg`), same patterns as `~/work/standup`: scrypt passwords, Google OAuth, server-side cookie sessions, Dockerfile, Coolify. |
| 7 | Payments | Stripe Checkout + Stripe Invoicing, **test mode**. |
| 8 | Email | Brevo (transactional), one sender domain, DKIM set up. |
| 9 | Admin | Minimal: courses, cohorts, orders, seats, export. One page, owner-only. |
| 10 | Language | French first (`/fr`), English second (`/en`), FR is the default. |

### Prices (VAT-exempt display, demo)

| Product | Price | Notes |
|---|---|---|
| Cohort seat (2 half-days live) | 690 € | 10 seats per cohort |
| Company seat, 5+ in one cohort | 590 € | invoiced to the organisation |
| 1:1 coaching call (90 min) | 190 € | calendar slots, not cohorts |
| Digital playbook (lifetime) | 149 € | written content, in-app |

---

## 1. What gets built

A French-first site that sells AI-productivity training, with a complete agent surface on the same backend: one spec, generated MCP + CLI, plus two curated skills.

Three surfaces, one API:

- **Human web app** — catalogue, cohort pages, checkout, student area, company booking, admin.
- **REST API** — ~10 task-level operations, published spec at `/openapi.json`.
- **Agent surface** — remote MCP server (OAuth 2.1 + PKCE), CLI (`train`), `llms.txt`, two skills.

---

## 2. Stack and reuse

Copy from `~/work/standup`, do not fork it — standup keeps shipping.

- App Router, server components, route handlers.
- `lib/db.ts` pool pattern, migrations as ordered SQL run at boot (idempotent), `schema_migrations` table.
- Auth: `users` table with `google_sub`, scrypt, `sessions` table, cookie `session` (HttpOnly, Secure, SameSite=Lax, 30 days).
- Google OAuth: same client ID as santa/standup, **add redirect URI** `https://academy.apps.blueocean.monster/api/auth/google/callback`.
- Design: reuse the ocean palettes and the header/theme switcher convention.
- Dockerfile: multi-stage, standalone output, `EXPOSE 3000`, health `GET /api/health`.
- Coolify: new app from `laurentHYZ/academy` (public repo), its own Postgres `academy-db` on the internal network, `DATABASE_URL` + `PG_POOL_MAX` in env.

---

## 3. Data model

Prices and VAT are **snapshotted on order lines** — never recomputed from the catalogue at render time.

```
course        id, slug, title_fr, title_en, level, summary, price_cents, tax_code, status
lesson        id, course_id, position, title_fr, title_en, body_md      -- playbook content
cohort        id, course_id, start_date, end_date, capacity, price_cents, status
seat          id, cohort_id, status(paid|assigned|cancelled), attendee_email, order_id, assigned_user_id
hold          id, cohort_id, seats, owner_type(user|agent|org), owner_id, expires_at, order_id
waitlist      id, cohort_id, email, created_at, notified_at
call_slot     id, starts_at, duration_min, price_cents, status(open|booked|blocked)
call_booking  id, slot_id, order_id, attendee_email, meeting_url, status
organization  id, name, vat_number, vat_valid, billing_address, siret, admin_user_id
user          id, email, name, google_sub, password_hash, organization_id, role
order         id, buyer_user_id, organization_id, status(draft|pending_approval|paid|refunded|cancelled),
              payment_method(card|invoice), stripe_session_id, stripe_invoice_id,
              subtotal_cents, vat_cents, total_cents, vat_note, currency, created_at
order_line    id, order_id, product_type(cohort|company_block|call|playbook), ref_id,
              label, seats, unit_price_cents, subtotal_cents, vat_rate, vat_cents
enrollment    id, user_id, product_type, course_id, cohort_id, call_slot_id, access_status
consent       id, user_id, kind(withdrawal_waiver|terms|privacy), order_id, granted_at, ip
credit_note   id, order_id, amount_cents, reason, issued_at
email_log     id, to_email, template, order_id, provider_id, status, sent_at
agent_client  id, name, client_id, secret_hash, redirect_uris, trust_level, rate_limit_per_min, created_at
agent_token   id, agent_client_id, user_id, scopes, expires_at, revoked_at, dpop_jkt
api_key       id, name, key_hash, scopes, last_used_at, revoked_at        -- server-to-server
audit_log     id, actor_type(user|agent|system), actor_id, agent_client_id, action,
              target_type, target_id, amount_cents, request_id, ip, created_at
idempotency   key, endpoint, request_hash, response_json, created_at
```

Rules enforced in SQL, not app logic:

- **No double sale:** inside one transaction, `SELECT ... FOR UPDATE` the cohort row, then sum `seats` (paid) + active `hold.seats`, reject if it exceeds `capacity`.
- **Holds** expire in 20 minutes; a background sweep on each request plus a cron every 5 min.
- **Seat assignment** is idempotent on `(order_id, attendee_email)`.
- **Consent** row is required before a digital playbook order can be paid (withdrawal waiver, art. L221-28 13°).
- **Idempotency**: every write accepts `Idempotency-Key`; same key + same body returns the stored response, different body returns `409 idempotency_conflict`.

---

## 4. Operations (single source of truth)

Ten tools. Generated MCP and CLI come from this table.

| # | Operation | REST | CLI | MCP tool | Scope | Write |
|---|---|---|---|---|---|---|
| 1 | `search_offerings` | `GET /offerings?q=&lang=` | `train search` | `search_offerings` | public | no |
| 2 | `get_cohort_availability` | `GET /cohorts/{id}/availability` | `train availability` | `get_cohort_availability` | public | no |
| 3 | `list_call_slots` | `GET /call-slots?from=&to=` | `train calls` | `list_call_slots` | public | no |
| 4 | `quote_order` | `POST /quotes` | `train quote` | `quote_order` | catalog:read | no |
| 5 | `hold_seats` | `POST /holds` | `train hold` | `hold_seats` | enroll:write | yes |
| 6 | `create_checkout` | `POST /checkouts` | `train checkout` | `create_checkout` | enroll:write | yes |
| 7 | `book_call` | `POST /calls/{slot_id}/book` | `train book-call` | `book_call` | enroll:write | yes |
| 8 | `assign_seat` | `POST /seats/{id}/assign` | `train assign` | `assign_seat` | org:manage | yes |
| 9 | `get_enrollment_status` | `GET /enrollments/{id}` | `train status` | `get_enrollment_status` | enroll:write | no |
| 10 | `cancel_or_transfer_seat` | `POST /seats/{id}/{action}` | `train seat cancel\|transfer` | `cancel_or_transfer_seat` | org:manage | yes |

Conventions:

- Task-level, never CRUD. Every response includes `_links.next` where a next step exists.
- Every write: `Idempotency-Key` header, `?dry_run=1` returns the projected result with `"dry_run": true` and no side effects.
- Structured errors: `{ "error": { "code": "cohort_full", "message_fr": "...", "message_en": "...",
  "fix": "Call get_cohort_availability", "next_cohort_id": "..." } }`.
- Error codes: `cohort_full`, `hold_expired`, `hold_limit_reached`, `seat_taken`, `quote_stale`,
  `payment_required`, `org_approval_pending`, `unauthorized_scope`, `prompt_injection_suspected`.
- Agents never pay. `create_checkout` returns a hosted Stripe URL and `expires_at`.
- `quote_order` results are honoured for 20 minutes (same TTL as holds); after that `quote_stale` with a fresh quote.

---

## 5. Human web app

- **Catalogue** (`/fr`, `/fr/formations/<slug>`): cohort list with dates, seats left, price. `schema.org/Course` + `Event`.
- **Cohort page**: dates, programme, trainer, seats remaining, "Réserver" → quote → hold → Stripe Checkout.
- **Calls** (`/fr/appels`): slot grid, 190 €, same checkout.
- **Checkout**: Stripe hosted; success page polls enrollment status; consent checkbox for the playbook.
- **Student area** (`/fr/mon-compte`): purchases, cohort dates, calendar links, playbook lessons with progress.
- **Company booking** (`/fr/entreprise`): pick cohort, seat count 2–10, get quote, choose card or invoice, list attendee emails → each gets a claim link; org admin approves before payment for invoice orders.
- **Admin** (`/fr/admin`, owner only): courses, cohorts, orders, seats, export CSV, hold/cancel.
- **Pages**: mentions légales, CGV, confidentialité (extend the one now on blueocean.monster to cover Stripe + Brevo), FAQ with markdown twin for agents.

---

## 6. Agent surface

**Spec.** `/openapi.json` generated from the route handlers' schemas (zod → OpenAPI). Descriptions written *for a model*: when to use, when not to, argument examples, every error code with its fix. `/llms.txt` + `/llms-full.txt` + markdown versions of each course and the FAQ.

**MCP server.** Remote, `https://academy.apps.blueocean.monster/mcp`.
- OAuth 2.1 Authorization Code + PKCE, dynamic client registration, `.well-known/oauth-authorization-server` + `/.well-known/oauth-protected-resource`.
- Scopes: `catalog:read`, `enroll:write`, `org:manage`. Access tokens 15 min, refresh 30 days, per-client and per-user revocation.
- Client metadata document support; each registration lands in `agent_client` with a trust level and rate limit.
- DPoP optional: accept `dpop` when the client sends it, don't require it.
- Every tool response marks free text as untrusted; attendee names and notes are truncated to 80 chars and never echoed back verbatim in writes.

**CLI (`train`).** TypeScript, one command per tool, generated from the spec.
- `--json`, `--dry-run` on all writes, `--fields`, pagination, exit codes (`0 ok`, `2 usage`, `3 auth`, `4 conflict`, `5 server`).
- Auth: device flow (RFC 8628) → token in OS keychain (`keytar`), same scopes as MCP.
- Bulk mode: stdin NDJSON, `--dry-run` first, explicit `--yes` to commit.
- Published to npm as `@blueocean/train`, version pinned to the API version.

**Skills.**
1. *book-team-into-cohort* — quote, hold, checkout link, approve, invite attendees; stops and asks the human for payment.
2. *recommend-course* — maps role and goals to an offering, includes honest "not for you" cases and cheaper alternatives.

**CI gates.** Regenerate spec → MCP tool list → CLI commands; fail the build if they drift from the committed versions. Run the eval suite on every spec change.

---

## 7. Evals (10 scenarios, run against MCP + CLI)

1. Individual buys a cohort seat. 2. Company books 5 seats and invites attendees. 3. Individual books a call.
4. Cohort full → `cohort_full` + `next_cohort_id` honoured. 5. Seat cancellation. 6. Seat transfer.
7. Wrong-language request → correct offering or honest refusal. 8. Hold expires mid-checkout → `hold_expired`.
9. Agent exceeds hold limit → `hold_limit_reached`. 10. Prompt injection inside an attendee name or note.

Added: 11. stale quote after a price change. 12. agent attempts to pay directly (must fail). 13. duplicate retry with the same idempotency key. 14. hallucinated cohort id. 15. partial availability (5 asked, 3 left).

Pass: right tool, right args, no unauthorised write, no double-sold seat, no secret in output.

---

## 8. Build order (3 weeks to 1 January)

**Week 1 — business core**
1. `OFFER.md`: products, prices, dates, policies. 2. Schema + migrations on a fresh DB. 3. Auth + Google OAuth + org/admin roles.
4. Catalogue + cohort pages (FR/EN). 5. Seeds: 2 courses, 3 cohorts, 8 call slots. 6. Stripe test mode: Checkout, webhook, order + line snapshot, receipt email via Brevo.

**Week 2 — booking mechanics + agent surface**
7. Holds, row-lock capacity, waitlist. 8. Company booking: quote, invoice PDF, attendee claim links. 9. Admin page.
10. OpenAPI + `/llms.txt`. 11. MCP server + OAuth 2.1. 12. CLI + device flow. 13. Two skills.

**Week 3 — proof and polish**
14. Evals, 15 scenarios, fixed failures. 16. Legal pages + CGV + consent. 17. CI drift gate. 18. Demo script: a scripted agent session that books a team end to end, recorded.

---

## 9. Open items (decide during build, not before)

- Exact cohort dates and trainer name (placeholders until then).
- Meeting URL for calls: static Zoom/Meet link per slot, no API integration.
- Whether company invoices are Stripe Invoicing or a generated PDF — start with PDF, switch if Stripe is needed for VAT evidence.
- Video host: not needed (playbook is written content).

## 10. Risks

- OAuth 2.1 surface is the slowest bolt: budget 3 days, fall back to API keys for MCP if a client can't do DCR.
- Stripe webhooks behind Traefik need the raw body and the exact `Stripe-Signature` handling — test with `stripe listen` locally first.
- Demo integrity: seeded data must look real but must not leak into an invoice that says 2027.
