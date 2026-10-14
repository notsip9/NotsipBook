-- Repair platform control-center tables if an earlier migration was recorded as applied
-- while the tables were absent from the production database. All operations are additive
-- and idempotent; existing tables and data are preserved.

CREATE TABLE IF NOT EXISTS "platform_settings" (
    "key" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "description" TEXT,
    "value" JSONB NOT NULL,
    "updated_by_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "platform_settings_pkey" PRIMARY KEY ("key")
);

CREATE TABLE IF NOT EXISTS "managed_features" (
    "id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "is_core" BOOLEAN NOT NULL DEFAULT false,
    "created_by_id" TEXT,
    "updated_by_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "managed_features_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "release_requests" (
    "id" TEXT NOT NULL,
    "target" TEXT NOT NULL,
    "version_label" TEXT,
    "notes" TEXT,
    "status" TEXT NOT NULL DEFAULT 'QUEUED',
    "provider" TEXT,
    "external_id" TEXT,
    "error_message" TEXT,
    "requested_by_id" TEXT NOT NULL,
    "dispatched_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "release_requests_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "platform_settings_category_idx" ON "platform_settings"("category");
CREATE UNIQUE INDEX IF NOT EXISTS "managed_features_key_key" ON "managed_features"("key");
CREATE INDEX IF NOT EXISTS "managed_features_category_enabled_idx" ON "managed_features"("category", "enabled");
CREATE INDEX IF NOT EXISTS "release_requests_status_created_at_idx" ON "release_requests"("status", "created_at");
CREATE INDEX IF NOT EXISTS "release_requests_requested_by_id_created_at_idx" ON "release_requests"("requested_by_id", "created_at");
