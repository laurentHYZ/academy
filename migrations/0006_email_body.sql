-- 0006_email_body.sql — keep what we would have sent, so the demo can show it
-- and a missing provider does not lose an invitation link.

ALTER TABLE email_log ADD COLUMN IF NOT EXISTS body text;
ALTER TABLE email_log ADD COLUMN IF NOT EXISTS subject text;
