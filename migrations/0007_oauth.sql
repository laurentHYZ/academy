-- 0007_oauth.sql — authorization codes for the MCP OAuth 2.1 flow.

CREATE TABLE IF NOT EXISTS oauth_codes (
  code                  text PRIMARY KEY,
  agent_client_id       text NOT NULL REFERENCES agent_clients(id) ON DELETE CASCADE,
  user_id               text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  redirect_uri          text NOT NULL,
  scopes                text[] NOT NULL DEFAULT '{}',
  code_challenge        text NOT NULL,
  code_challenge_method text NOT NULL DEFAULT 'S256',
  expires_at            timestamptz NOT NULL,
  used_at               timestamptz,
  created_at            timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS oauth_codes_expiry_idx ON oauth_codes (expires_at);
