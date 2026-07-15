-- CreateEnum
CREATE TYPE "MediaProcessingStatus" AS ENUM ('PENDING', 'READY', 'SOURCE_ONLY', 'FAILED');

-- CreateEnum
CREATE TYPE "ModerationStatus" AS ENUM ('PENDING', 'APPROVED', 'FLAGGED', 'REJECTED');

-- CreateEnum
CREATE TYPE "OutboxStatus" AS ENUM ('PENDING', 'PROCESSING', 'PROCESSED', 'FAILED');

-- CreateEnum
CREATE TYPE "WalletLedgerDirection" AS ENUM ('DEBIT', 'CREDIT');

-- CreateEnum
CREATE TYPE "WalletLedgerEntryType" AS ENUM ('CHAT_TRANSFER', 'ADMIN_CREDIT', 'ADMIN_DEBIT', 'EXTERNAL_DEPOSIT', 'EXTERNAL_WITHDRAWAL');

-- AlterTable
ALTER TABLE "media_objects" ADD COLUMN     "moderation_status" "ModerationStatus" NOT NULL DEFAULT 'PENDING',
ADD COLUMN     "processed_at" TIMESTAMP(3),
ADD COLUMN     "processing_metadata" JSONB NOT NULL DEFAULT '{}',
ADD COLUMN     "processing_status" "MediaProcessingStatus" NOT NULL DEFAULT 'PENDING',
ADD COLUMN     "streaming_url" TEXT,
ADD COLUMN     "thumbnail_url" TEXT;

-- CreateTable
CREATE TABLE "reel_comments" (
    "id" TEXT NOT NULL,
    "reel_id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "reel_comments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "wallet_ledger_entries" (
    "id" TEXT NOT NULL,
    "wallet_account_id" TEXT NOT NULL,
    "transfer_id" TEXT,
    "direction" "WalletLedgerDirection" NOT NULL,
    "entry_type" "WalletLedgerEntryType" NOT NULL,
    "amount_notsip" DECIMAL(18,2) NOT NULL,
    "balance_after" DECIMAL(18,2) NOT NULL,
    "metadata" JSONB NOT NULL DEFAULT '{}',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "wallet_ledger_entries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "app_outbox_events" (
    "id" TEXT NOT NULL,
    "event_type" TEXT NOT NULL,
    "aggregate_type" TEXT NOT NULL,
    "aggregate_id" TEXT NOT NULL,
    "payload" JSONB NOT NULL DEFAULT '{}',
    "status" "OutboxStatus" NOT NULL DEFAULT 'PENDING',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "available_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "processed_at" TIMESTAMP(3),
    "last_error" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "app_outbox_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "creator_rollups" (
    "user_id" TEXT NOT NULL,
    "follower_count" INTEGER NOT NULL DEFAULT 0,
    "friend_count" INTEGER NOT NULL DEFAULT 0,
    "post_count" INTEGER NOT NULL DEFAULT 0,
    "reel_count" INTEGER NOT NULL DEFAULT 0,
    "update_count" INTEGER NOT NULL DEFAULT 0,
    "recent_engagements" INTEGER NOT NULL DEFAULT 0,
    "score" INTEGER NOT NULL DEFAULT 0,
    "last_calculated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "creator_rollups_pkey" PRIMARY KEY ("user_id")
);

-- CreateIndex
CREATE INDEX "reel_comments_reel_id_created_at_idx" ON "reel_comments"("reel_id", "created_at");

-- CreateIndex
CREATE INDEX "reel_comments_user_id_idx" ON "reel_comments"("user_id");

-- CreateIndex
CREATE INDEX "wallet_ledger_entries_wallet_account_id_created_at_idx" ON "wallet_ledger_entries"("wallet_account_id", "created_at");

-- CreateIndex
CREATE INDEX "wallet_ledger_entries_transfer_id_idx" ON "wallet_ledger_entries"("transfer_id");

-- CreateIndex
CREATE INDEX "app_outbox_events_status_available_at_created_at_idx" ON "app_outbox_events"("status", "available_at", "created_at");

-- CreateIndex
CREATE INDEX "app_outbox_events_aggregate_type_aggregate_id_idx" ON "app_outbox_events"("aggregate_type", "aggregate_id");

-- CreateIndex
CREATE INDEX "creator_rollups_score_last_calculated_at_idx" ON "creator_rollups"("score", "last_calculated_at");

-- CreateIndex
CREATE INDEX "media_objects_processing_status_created_at_idx" ON "media_objects"("processing_status", "created_at");

-- CreateIndex
CREATE INDEX "media_objects_streaming_url_idx"
  ON "media_objects"("streaming_url")
  WHERE "deleted_at" IS NULL AND "streaming_url" IS NOT NULL;

-- CreateIndex
CREATE INDEX "media_objects_thumbnail_url_idx"
  ON "media_objects"("thumbnail_url")
  WHERE "deleted_at" IS NULL AND "thumbnail_url" IS NOT NULL;

-- AddForeignKey
ALTER TABLE "reel_comments" ADD CONSTRAINT "reel_comments_reel_id_fkey" FOREIGN KEY ("reel_id") REFERENCES "reels"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reel_comments" ADD CONSTRAINT "reel_comments_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "wallet_ledger_entries" ADD CONSTRAINT "wallet_ledger_entries_wallet_account_id_fkey" FOREIGN KEY ("wallet_account_id") REFERENCES "wallet_accounts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "wallet_ledger_entries" ADD CONSTRAINT "wallet_ledger_entries_transfer_id_fkey" FOREIGN KEY ("transfer_id") REFERENCES "wallet_transfers"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "creator_rollups" ADD CONSTRAINT "creator_rollups_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- RenameIndex
ALTER INDEX "institutions_name_country_type_key" RENAME TO "institutions_name_country_code_type_key";
