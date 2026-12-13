-- 0001_init.sql — Blue Ocean Academy core schema.
-- Invariants that must hold under concurrency live here, not in app code.

CREATE TABLE IF NOT EXISTS organizations (
  id             text PRIMARY KEY,
  name           text NOT NULL,
  vat_number     text,
  vat_valid      boolean NOT NULL DEFAULT false,
  billing_address text,
  siret          text,
  admin_user_id  text,
  created_at     timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS users (
  id              text PRIMARY KEY,
  email           text NOT NULL,
  name            text NOT NULL,
  google_sub      text,
  password_hash   text,
  organization_id text,
  role            text NOT NULL DEFAULT 'student'
                  CHECK (role IN ('student', 'org_admin', 'owner')),
  created_at      timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS users_email_key ON users (lower(email));
CREATE UNIQUE INDEX IF NOT EXISTS users_google_sub_key
  ON users (google_sub) WHERE google_sub IS NOT NULL;
CREATE INDEX IF NOT EXISTS users_org_idx ON users (organization_id);

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'organizations_admin_fk') THEN
    ALTER TABLE organizations
      ADD CONSTRAINT organizations_admin_fk
      FOREIGN KEY (admin_user_id) REFERENCES users(id) ON DELETE SET NULL;
    ALTER TABLE users
      ADD CONSTRAINT users_org_fk
      FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE SET NULL;
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS sessions (
  token      text PRIMARY KEY,
  user_id    text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS sessions_user_idx ON sessions (user_id);

-- ---------------------------------------------------------------- catalogue

CREATE TABLE IF NOT EXISTS courses (
  id           text PRIMARY KEY,
  slug         text NOT NULL UNIQUE,
  title_fr     text NOT NULL,
  title_en     text NOT NULL,
  level        text NOT NULL DEFAULT 'fondamentaux',
  summary_fr   text NOT NULL,
  summary_en   text NOT NULL,
  price_cents  integer NOT NULL CHECK (price_cents >= 0),
  tax_code     text NOT NULL DEFAULT 'exempt_261_4_4',
  status       text NOT NULL DEFAULT 'draft'
               CHECK (status IN ('draft', 'published', 'archived')),
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS lessons (
  id        text PRIMARY KEY,
  course_id text NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  position  integer NOT NULL,
  title_fr  text NOT NULL,
  title_en  text NOT NULL,
  body_md   text NOT NULL,
  UNIQUE (course_id, position)
);

CREATE TABLE IF NOT EXISTS cohorts (
  id          text PRIMARY KEY,
  course_id   text NOT NULL REFERENCES courses(id) ON DELETE RESTRICT,
  start_date  date NOT NULL,
  end_date    date NOT NULL,
  capacity    integer NOT NULL CHECK (capacity > 0),
  price_cents integer NOT NULL CHECK (price_cents >= 0),
  status      text NOT NULL DEFAULT 'open'
              CHECK (status IN ('open', 'closed', 'cancelled')),
  trainer     text,
  created_at  timestamptz NOT NULL DEFAULT now(),
  CHECK (end_date >= start_date)
);
CREATE INDEX IF NOT EXISTS cohorts_course_idx ON cohorts (course_id, start_date);

CREATE TABLE IF NOT EXISTS call_slots (
  id           text PRIMARY KEY,
  starts_at    timestamptz NOT NULL,
  duration_min integer NOT NULL DEFAULT 90,
  price_cents  integer NOT NULL CHECK (price_cents >= 0),
  status       text NOT NULL DEFAULT 'open'
               CHECK (status IN ('open', 'booked', 'blocked')),
  meeting_url  text,
  created_at   timestamptz NOT NULL DEFAULT now(),
  UNIQUE (starts_at)
);

-- Single row. Bumped by trigger on any catalogue change; order/quote rows compare
-- against it to detect a stale quote without mutating historical prices.
CREATE TABLE IF NOT EXISTS catalog_state (
  id      boolean PRIMARY KEY DEFAULT true CHECK (id),
  version bigint NOT NULL DEFAULT 1
);
INSERT INTO catalog_state (id, version) VALUES (true, 1) ON CONFLICT (id) DO NOTHING;

CREATE OR REPLACE FUNCTION bump_catalog_version() RETURNS trigger AS $$
BEGIN
  UPDATE catalog_state SET version = version + 1 WHERE id = true;
  RETURN NULL;
END $$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS courses_bump_version ON courses;
CREATE TRIGGER courses_bump_version AFTER INSERT OR UPDATE OR DELETE ON courses
  FOR EACH STATEMENT EXECUTE FUNCTION bump_catalog_version();
DROP TRIGGER IF EXISTS cohorts_bump_version ON cohorts;
CREATE TRIGGER cohorts_bump_version AFTER INSERT OR UPDATE OR DELETE ON cohorts
  FOR EACH STATEMENT EXECUTE FUNCTION bump_catalog_version();
DROP TRIGGER IF EXISTS call_slots_bump_version ON call_slots;
CREATE TRIGGER call_slots_bump_version AFTER INSERT OR UPDATE OR DELETE ON call_slots
  FOR EACH STATEMENT EXECUTE FUNCTION bump_catalog_version();

-- ---------------------------------------------------------------- orders

CREATE TABLE IF NOT EXISTS quotes (
  id              text PRIMARY KEY,
  owner_type      text NOT NULL CHECK (owner_type IN ('user', 'agent', 'org')),
  owner_id        text NOT NULL,
  payload         jsonb NOT NULL,
  subtotal_cents  integer NOT NULL,
  vat_cents       integer NOT NULL DEFAULT 0,
  total_cents     integer NOT NULL,
  catalog_version bigint NOT NULL,
  expires_at      timestamptz NOT NULL,
  order_id        text,
  created_at      timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS quotes_owner_idx ON quotes (owner_type, owner_id, created_at DESC);

CREATE TABLE IF NOT EXISTS orders (
  id                text PRIMARY KEY,
  buyer_user_id     text REFERENCES users(id) ON DELETE SET NULL,
  organization_id   text REFERENCES organizations(id) ON DELETE SET NULL,
  status            text NOT NULL DEFAULT 'draft'
                    CHECK (status IN ('draft', 'pending_approval', 'paid', 'refunded', 'cancelled')),
  payment_method    text CHECK (payment_method IN ('card', 'invoice')),
  quote_id          text REFERENCES quotes(id) ON DELETE SET NULL,
  stripe_session_id text UNIQUE,
  stripe_invoice_id text,
  subtotal_cents    integer NOT NULL DEFAULT 0,
  vat_cents         integer NOT NULL DEFAULT 0,
  total_cents       integer NOT NULL DEFAULT 0,
  vat_note          text,
  currency          text NOT NULL DEFAULT 'EUR',
  approved_by       text REFERENCES users(id) ON DELETE SET NULL,
  approved_at       timestamptz,
  paid_at           timestamptz,
  created_at        timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS order_lines (
  id               text PRIMARY KEY,
  order_id         text NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  product_type     text NOT NULL
                   CHECK (product_type IN ('cohort', 'company_block', 'call', 'playbook')),
  ref_id           text,
  label            text NOT NULL,
  seats            integer NOT NULL DEFAULT 1 CHECK (seats > 0),
  unit_price_cents integer NOT NULL,
  subtotal_cents   integer NOT NULL,
  vat_rate         numeric(5, 4) NOT NULL DEFAULT 0,
  vat_cents        integer NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS order_lines_order_idx ON order_lines (order_id);

-- A hold reserves capacity but creates no seat rows. Paid seats and live holds are
-- the two halves of the same ledger; both are read by cohort_availability().
CREATE TABLE IF NOT EXISTS holds (
  id         text PRIMARY KEY,
  cohort_id  text NOT NULL REFERENCES cohorts(id) ON DELETE CASCADE,
  seats      integer NOT NULL CHECK (seats > 0),
  owner_type text NOT NULL CHECK (owner_type IN ('user', 'agent', 'org')),
  owner_id   text NOT NULL,
  expires_at timestamptz NOT NULL,
  order_id   text REFERENCES orders(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS holds_live_idx ON holds (cohort_id, expires_at);
CREATE INDEX IF NOT EXISTS holds_owner_idx ON holds (owner_type, owner_id, expires_at);

CREATE TABLE IF NOT EXISTS seats (
  id               text PRIMARY KEY,
  cohort_id        text NOT NULL REFERENCES cohorts(id) ON DELETE CASCADE,
  status           text NOT NULL DEFAULT 'paid'
                   CHECK (status IN ('paid', 'assigned', 'cancelled')),
  attendee_email   text,
  order_id         text REFERENCES orders(id) ON DELETE CASCADE,
  assigned_user_id text REFERENCES users(id) ON DELETE SET NULL,
  created_at       timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS seats_order_email_key
  ON seats (order_id, lower(attendee_email)) WHERE attendee_email IS NOT NULL;
CREATE INDEX IF NOT EXISTS seats_cohort_idx ON seats (cohort_id, status);
CREATE INDEX IF NOT EXISTS seats_user_idx ON seats (assigned_user_id);

CREATE TABLE IF NOT EXISTS waitlist (
  id          text PRIMARY KEY,
  cohort_id   text NOT NULL REFERENCES cohorts(id) ON DELETE CASCADE,
  email       text NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  notified_at timestamptz,
  UNIQUE (cohort_id, email)
);

CREATE TABLE IF NOT EXISTS call_bookings (
  id             text PRIMARY KEY,
  slot_id        text NOT NULL UNIQUE REFERENCES call_slots(id) ON DELETE RESTRICT,
  order_id       text NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  attendee_email text NOT NULL,
  status         text NOT NULL DEFAULT 'booked'
                 CHECK (status IN ('booked', 'cancelled', 'completed')),
  meeting_url    text,
  created_at     timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS enrollments (
  id            text PRIMARY KEY,
  user_id       text REFERENCES users(id) ON DELETE SET NULL,
  product_type  text NOT NULL
                CHECK (product_type IN ('cohort', 'company_block', 'call', 'playbook')),
  course_id     text REFERENCES courses(id) ON DELETE SET NULL,
  cohort_id     text REFERENCES cohorts(id) ON DELETE SET NULL,
  call_slot_id  text REFERENCES call_slots(id) ON DELETE SET NULL,
  seat_id       text REFERENCES seats(id) ON DELETE SET NULL,
  order_id      text REFERENCES orders(id) ON DELETE SET NULL,
  access_status text NOT NULL DEFAULT 'active'
                CHECK (access_status IN ('pending', 'active', 'revoked')),
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS enrollments_seat_key
  ON enrollments (seat_id) WHERE seat_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS enrollments_call_key
  ON enrollments (call_slot_id) WHERE call_slot_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS enrollments_user_idx ON enrollments (user_id);

CREATE TABLE IF NOT EXISTS lesson_progress (
  user_id    text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  lesson_id  text NOT NULL REFERENCES lessons(id) ON DELETE CASCADE,
  percent    integer NOT NULL DEFAULT 0 CHECK (percent BETWEEN 0 AND 100),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, lesson_id)
);

-- Attendee invite: the org types an email, the attendee turns it into a seat.
CREATE TABLE IF NOT EXISTS claim_tokens (
  id         text PRIMARY KEY,
  token_hash text NOT NULL UNIQUE,
  seat_id    text NOT NULL REFERENCES seats(id) ON DELETE CASCADE,
  email      text NOT NULL,
  expires_at timestamptz NOT NULL,
  claimed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS consents (
  id         text PRIMARY KEY,
  user_id    text REFERENCES users(id) ON DELETE SET NULL,
  kind       text NOT NULL
             CHECK (kind IN ('withdrawal_waiver', 'terms', 'privacy')),
  order_id   text REFERENCES orders(id) ON DELETE SET NULL,
  granted_at timestamptz NOT NULL DEFAULT now(),
  ip         inet
);

CREATE TABLE IF NOT EXISTS credit_notes (
  id           text PRIMARY KEY,
  order_id     text NOT NULL REFERENCES orders(id) ON DELETE RESTRICT,
  amount_cents integer NOT NULL CHECK (amount_cents > 0),
  reason       text NOT NULL,
  issued_at    timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS email_log (
  id          text PRIMARY KEY,
  to_email    text NOT NULL,
  template    text NOT NULL,
  order_id    text REFERENCES orders(id) ON DELETE SET NULL,
  provider_id text,
  status      text NOT NULL DEFAULT 'queued'
              CHECK (status IN ('queued', 'sent', 'failed', 'suppressed')),
  sent_at     timestamptz,
  created_at  timestamptz NOT NULL DEFAULT now()
);

-- ---------------------------------------------------------------- agents

CREATE TABLE IF NOT EXISTS agent_clients (
  id                  text PRIMARY KEY,
  name                text NOT NULL,
  client_id           text NOT NULL UNIQUE,
  secret_hash         text,                              -- NULL for public clients (DCR)
  redirect_uris       text[] NOT NULL DEFAULT '{}',
  trust_level         text NOT NULL DEFAULT 'standard'
                      CHECK (trust_level IN ('standard', 'partner', 'first_party')),
  rate_limit_per_min  integer NOT NULL DEFAULT 60,
  max_concurrent_holds integer NOT NULL DEFAULT 2,
  max_seats_per_hold  integer NOT NULL DEFAULT 10,
  created_at          timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS agent_tokens (
  id                 text PRIMARY KEY,
  agent_client_id    text NOT NULL REFERENCES agent_clients(id) ON DELETE CASCADE,
  user_id            text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  access_token_hash  text NOT NULL UNIQUE,
  refresh_token_hash text UNIQUE,
  scopes             text[] NOT NULL DEFAULT '{}',
  expires_at         timestamptz NOT NULL,
  revoked_at         timestamptz,
  dpop_jkt           text,
  created_at         timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS api_keys (
  id           text PRIMARY KEY,
  name         text NOT NULL,
  key_hash     text NOT NULL UNIQUE,
  scopes       text[] NOT NULL DEFAULT '{}',
  last_used_at timestamptz,
  revoked_at   timestamptz,
  created_at   timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS audit_log (
  id              bigserial PRIMARY KEY,
  actor_type      text NOT NULL CHECK (actor_type IN ('user', 'agent', 'system')),
  actor_id        text,
  agent_client_id text,
  action          text NOT NULL,
  target_type     text,
  target_id       text,
  amount_cents    integer,
  request_id      text,
  ip              inet,
  created_at      timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS audit_log_target_idx ON audit_log (target_type, target_id);
CREATE INDEX IF NOT EXISTS audit_log_created_idx ON audit_log (created_at DESC);

-- Write lock, not a result cache: the row is inserted as 'pending' before the
-- side effect runs, so a concurrent retry loses the race instead of charging twice.
CREATE TABLE IF NOT EXISTS idempotency (
  key           text NOT NULL,
  endpoint      text NOT NULL,
  actor         text NOT NULL,
  request_hash  text,
  state         text NOT NULL DEFAULT 'pending'
                CHECK (state IN ('pending', 'completed')),
  status_code   integer,
  response_json jsonb,
  created_at    timestamptz NOT NULL DEFAULT now(),
  completed_at  timestamptz,
  PRIMARY KEY (key, endpoint, actor)
);
CREATE INDEX IF NOT EXISTS idempotency_pending_idx
  ON idempotency (endpoint, created_at) WHERE state = 'pending';

CREATE TABLE IF NOT EXISTS webhook_events (
  id           text PRIMARY KEY,          -- stripe event id
  type         text NOT NULL,
  payload      jsonb NOT NULL,
  received_at  timestamptz NOT NULL DEFAULT now(),
  processed_at timestamptz,
  error        text
);

-- Gapless French invoice numbering: a sequence would burn numbers on rollback.
CREATE TABLE IF NOT EXISTS invoice_counter (
  year        integer PRIMARY KEY,
  last_number integer NOT NULL DEFAULT 0
);

-- ---------------------------------------------------------------- capacity

CREATE OR REPLACE FUNCTION cohort_availability(p_cohort_id text)
RETURNS TABLE (capacity integer, paid integer, held integer, available integer) AS $$
  SELECT c.capacity,
         COALESCE((SELECT count(*) FROM seats s
                    WHERE s.cohort_id = c.id AND s.status IN ('paid', 'assigned')), 0)::int,
         COALESCE((SELECT sum(h.seats) FROM holds h
                    WHERE h.cohort_id = c.id AND h.expires_at > now()), 0)::int,
         c.capacity
           - COALESCE((SELECT count(*) FROM seats s
                        WHERE s.cohort_id = c.id AND s.status IN ('paid', 'assigned')), 0)
           - COALESCE((SELECT sum(h.seats) FROM holds h
                        WHERE h.cohort_id = c.id AND h.expires_at > now()), 0)
  FROM cohorts c
  WHERE c.id = p_cohort_id;
$$ LANGUAGE sql STABLE;

-- The only way anything takes capacity. Locks the cohort row, re-reads both
-- halves of the ledger under the lock, and creates the hold or refuses.
CREATE OR REPLACE FUNCTION reserve_seats(
  p_cohort_id text,
  p_seats     integer,
  p_owner_type text,
  p_owner_id  text
) RETURNS jsonb AS $$
DECLARE
  v_capacity  integer;
  v_paid      integer;
  v_held      integer;
  v_available integer;
  v_hold_id   text;
BEGIN
  IF p_seats IS NULL OR p_seats < 1 THEN
    RETURN jsonb_build_object('ok', false, 'code', 'invalid_seats');
  END IF;

  SELECT capacity INTO v_capacity
    FROM cohorts WHERE id = p_cohort_id AND status = 'open'
    FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'code', 'cohort_not_found');
  END IF;

  SELECT count(*) INTO v_paid FROM seats
    WHERE cohort_id = p_cohort_id AND status IN ('paid', 'assigned');
  SELECT COALESCE(sum(seats), 0) INTO v_held FROM holds
    WHERE cohort_id = p_cohort_id AND expires_at > now();

  v_available := v_capacity - v_paid - v_held;
  IF v_available < p_seats THEN
    RETURN jsonb_build_object('ok', false, 'code', 'cohort_full', 'available', v_available);
  END IF;

  v_hold_id := 'hold_' || replace(gen_random_uuid()::text, '-', '');
  INSERT INTO holds (id, cohort_id, seats, owner_type, owner_id, expires_at)
  VALUES (v_hold_id, p_cohort_id, p_seats, p_owner_type, p_owner_id, now() + interval '20 minutes');

  RETURN jsonb_build_object('ok', true, 'hold_id', v_hold_id,
                            'available', v_available - p_seats);
END $$ LANGUAGE plpgsql;

-- The fix for cohort_full: the next open cohort of the same course that can take n seats.
CREATE OR REPLACE FUNCTION next_cohort(p_course_id text, p_after date, p_seats integer DEFAULT 1)
RETURNS text AS $$
  SELECT c.id FROM cohorts c
   WHERE c.course_id = p_course_id
     AND c.status = 'open'
     AND c.start_date > p_after
     AND (SELECT available FROM cohort_availability(c.id)) >= p_seats
   ORDER BY c.start_date
   LIMIT 1;
$$ LANGUAGE sql STABLE;

CREATE OR REPLACE FUNCTION create_quote(
  p_owner_type text, p_owner_id text, p_payload jsonb,
  p_subtotal integer, p_vat integer, p_total integer
) RETURNS quotes AS $$
  INSERT INTO quotes (id, owner_type, owner_id, payload, subtotal_cents, vat_cents,
                      total_cents, catalog_version, expires_at)
  VALUES ('q_' || replace(gen_random_uuid()::text, '-', ''), p_owner_type, p_owner_id,
          p_payload, p_subtotal, p_vat, p_total,
          (SELECT version FROM catalog_state WHERE id), now() + interval '20 minutes')
  RETURNING *;
$$ LANGUAGE sql;
