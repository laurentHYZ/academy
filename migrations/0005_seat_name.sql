-- 0005_seat_name.sql

ALTER TABLE seats ADD COLUMN IF NOT EXISTS attendee_name text;

-- Paid seats must be able to point at the order they came from.
CREATE INDEX IF NOT EXISTS seats_order_status_idx ON seats (order_id, status);
