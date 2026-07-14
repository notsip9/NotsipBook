CREATE INDEX IF NOT EXISTS refresh_sessions_token_hash_idx
  ON refresh_sessions(token_hash);
