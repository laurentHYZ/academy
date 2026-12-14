-- 0003_extras.sql — pieces the booking flow needs that 0001 did not carry.

CREATE TABLE IF NOT EXISTS order_attendee (
  order_id text NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  email    text NOT NULL,
  name     text,
  PRIMARY KEY (order_id, email)
);

ALTER TABLE courses
  ADD COLUMN IF NOT EXISTS playbook_price_cents integer NOT NULL DEFAULT 14900;

CREATE INDEX IF NOT EXISTS orders_status_idx ON orders (status, created_at DESC);
CREATE INDEX IF NOT EXISTS seats_order_idx ON seats (order_id);

-- One paid order per checkout session, enforced by the unique index already on
-- stripe_session_id; this index makes the webhook replay check cheap.
CREATE INDEX IF NOT EXISTS webhook_type_idx ON webhook_events (type, received_at DESC);

CREATE TABLE IF NOT EXISTS device_codes (
  device_code  text PRIMARY KEY,
  user_code    text NOT NULL UNIQUE,
  client_name  text,
  approved_by  text REFERENCES users(id) ON DELETE SET NULL,
  approved_at  timestamptz,
  expires_at   timestamptz NOT NULL,
  created_at   timestamptz NOT NULL DEFAULT now()
);
