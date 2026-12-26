-- CreateEnum
CREATE TYPE "NbRedemptionStatus" AS ENUM ('QUEUED', 'PENDING_PAYOUT', 'PAID', 'REJECTED');

-- AlterTable: store the OpenTimestamps receipt so anyone can re-verify the
-- daily Merkle root against Bitcoin once the calendar upgrades the timestamp.
ALTER TABLE "nb_anchor_manifests"
    ADD COLUMN "proof_base64" TEXT,
    ADD COLUMN "proof_calendar" TEXT;

-- CreateTable
CREATE TABLE "nb_redemption_requests" (
    "id" TEXT NOT NULL,
    "reference" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "wallet_account_id" TEXT NOT NULL,
    "amount_minor" BIGINT NOT NULL,
    "fee_minor" BIGINT NOT NULL DEFAULT 0,
    "payout_rwf" BIGINT NOT NULL,
    "earned_minor" BIGINT NOT NULL DEFAULT 0,
    "purchased_minor" BIGINT NOT NULL DEFAULT 0,
    "status" "NbRedemptionStatus" NOT NULL DEFAULT 'QUEUED',
    "payout_method" TEXT,
    "payout_destination" TEXT,
    "external_reference" TEXT,
    "note" TEXT,
    "processed_by_id" TEXT,
    "processed_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "nb_redemption_requests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "nb_revenue_events" (
    "id" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "amount_minor" BIGINT NOT NULL,
    "reference" TEXT NOT NULL,
    "metadata" JSONB NOT NULL DEFAULT '{}',
    "realized_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "nb_revenue_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "wallet_contacts" (
    "id" TEXT NOT NULL,
    "owner_id" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "address_type" TEXT NOT NULL DEFAULT 'USERNAME',
    "address_value" TEXT NOT NULL,
    "note" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "wallet_contacts_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "nb_redemption_requests_reference_key" ON "nb_redemption_requests"("reference");

-- CreateIndex
CREATE INDEX "nb_redemption_requests_user_id_created_at_idx" ON "nb_redemption_requests"("user_id", "created_at");

-- CreateIndex
CREATE INDEX "nb_redemption_requests_status_created_at_idx" ON "nb_redemption_requests"("status", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "nb_revenue_events_source_reference_key" ON "nb_revenue_events"("source", "reference");

-- CreateIndex
CREATE INDEX "nb_revenue_events_realized_at_idx" ON "nb_revenue_events"("realized_at");

-- CreateIndex
CREATE INDEX "nb_revenue_events_source_realized_at_idx" ON "nb_revenue_events"("source", "realized_at");

-- CreateIndex
CREATE UNIQUE INDEX "wallet_contacts_owner_id_address_value_key" ON "wallet_contacts"("owner_id", "address_value");

-- CreateIndex
CREATE INDEX "wallet_contacts_owner_id_label_idx" ON "wallet_contacts"("owner_id", "label");
