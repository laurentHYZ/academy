# Demo runbook

Everything below runs on **https://academy.apps.blueocean.monster**.

## Accounts

| Who | Email | Password | Role |
|---|---|---|---|
| Owner / admin | `demo@blueocean.monster` | `blue-ocean-demo-2027` | owner (admin at `/admin`) |
| Student | create at `/inscription` | — | student |

The owner account can approve invoice orders, create API keys and read the email outbox.

## Human flows

1. **Catalogue** — `/` (FR), `/en` (EN). Live seats and prices from Postgres.
2. **Individual seat** — `Réserver` on a card → quote → hold (20 min) → checkout → payment
   → student area `/mon-compte`.
3. **Company block** — `/entreprise`, 2–10 seats, 590 € per seat from 5. Invoice orders land
   in `pending_approval`; approve them in `/admin` → "Valider le paiement".
4. **1:1 call** — `/call-slots` data is live; booking is available through the API/CLI/MCP.
5. **Playbook** — 149 €, requires the withdrawal-waiver consent checkbox before payment.

## Payments

Stripe is not configured, so `create_checkout` returns `/paiement/<token>` — a page that
says it is a simulation and runs **the same fulfilment function as the Stripe webhook**
(seats, enrolments, claim links, emails). Set `STRIPE_SECRET_KEY` and
`STRIPE_WEBHOOK_SECRET` and the same code path switches to hosted Stripe Checkout.

## Agents

- Spec: `/openapi.json`
- Short brief: `/llms.txt` · Full: `/llms-full.txt`
- MCP: `POST /mcp` (streamable HTTP), discovery at `/mcp` (GET)
- OAuth 2.1: `/.well-known/oauth-authorization-server`, `/oauth/register` (DCR),
  `/oauth/authorize` (consent), `/oauth/token` (PKCE S256)
- API keys: `/admin` → "Nouvelle clé" (scopes `catalog:read`, `enroll:write`, `org:manage`)

### MCP client setup

```json
{
  "mcpServers": {
    "blue-ocean-academy": {
      "type": "http",
      "url": "https://academy.apps.blueocean.monster/mcp"
    }
  }
}
```

Clients that support OAuth 2.1 + DCR will register themselves and show the consent page.
Clients that only accept a bearer token can take an API key instead.

### CLI

```bash
export TRAIN_BASE=https://academy.apps.blueocean.monster
export TRAIN_TOKEN=ak_...            # from /admin
node cli/train.mjs search --q agents --lang fr
node cli/train.mjs availability --id coh_jan
node cli/train.mjs quote --product_type cohort --ref_id coh_jan --seats 2
node cli/train.mjs hold --cohort_id coh_jan --seats 2 --quote_id q_... --dry-run
```

## Eval suite

```bash
BASE=https://academy.apps.blueocean.monster \
DATABASE_URL=postgres://... node evals/run.mjs
```

15 scenarios: purchase, company block, call, full cohort, transfer, cancel + credit note,
language, expired hold, hold limit, prompt injection, stale quote, agent payment refusal,
idempotent retry, hallucinated id, partial availability. Locally: 15/15.

The harness **wipes orders, seats and holds** first — point it at a demo database only.

## What is simulated

- Payments (no Stripe key): demo provider, no money moves.
- Emails (no Brevo key): kept in `email_log` and shown at `/admin` under "Emails (outbox)".
- Google sign-in: hidden until `GOOGLE_CLIENT_ID`/`GOOGLE_CLIENT_SECRET` exist.
- Invoice PDF: not generated yet; invoice orders are marked paid and a credit note is issued
  on cancellation.
