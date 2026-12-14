-- 0004_call_holds.sql — reserve a 1:1 slot while the human pays.

ALTER TABLE call_slots ADD COLUMN IF NOT EXISTS held_until timestamptz;

ALTER TABLE call_slots DROP CONSTRAINT IF EXISTS call_slots_status_check;
ALTER TABLE call_slots
  ADD CONSTRAINT call_slots_status_check
  CHECK (status IN ('open', 'held', 'booked', 'blocked'));

UPDATE call_slots SET status = 'open', held_until = NULL
 WHERE status = 'held' AND (held_until IS NULL OR held_until < now());
