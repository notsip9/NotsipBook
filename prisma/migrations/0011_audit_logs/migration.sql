CREATE TABLE IF NOT EXISTS audit_logs (
  id TEXT NOT NULL,
  actor_id TEXT,
  target_user_id TEXT,
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT,
  ip_address TEXT,
  user_agent TEXT,
  metadata JSONB NOT NULL DEFAULT '{}',
  created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT audit_logs_pkey PRIMARY KEY (id)
);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'audit_logs_actor_id_fkey'
  ) THEN
    ALTER TABLE audit_logs
      ADD CONSTRAINT audit_logs_actor_id_fkey
      FOREIGN KEY (actor_id) REFERENCES users(id)
      ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'audit_logs_target_user_id_fkey'
  ) THEN
    ALTER TABLE audit_logs
      ADD CONSTRAINT audit_logs_target_user_id_fkey
      FOREIGN KEY (target_user_id) REFERENCES users(id)
      ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS audit_logs_actor_id_created_at_idx
  ON audit_logs(actor_id, created_at);

CREATE INDEX IF NOT EXISTS audit_logs_target_user_id_created_at_idx
  ON audit_logs(target_user_id, created_at);

CREATE INDEX IF NOT EXISTS audit_logs_action_created_at_idx
  ON audit_logs(action, created_at);

CREATE INDEX IF NOT EXISTS audit_logs_entity_type_entity_id_idx
  ON audit_logs(entity_type, entity_id);
