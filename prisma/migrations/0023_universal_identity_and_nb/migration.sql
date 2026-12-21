-- CreateEnum
CREATE TYPE "DevicePlatform" AS ENUM ('IOS', 'ANDROID', 'WEB', 'DESKTOP', 'UNKNOWN');

-- CreateEnum
CREATE TYPE "InviteStatus" AS ENUM ('PENDING', 'ACCEPTED', 'REVOKED', 'SLASHED');

-- CreateEnum
CREATE TYPE "StakeStatus" AS ENUM ('ACTIVE', 'RELEASED', 'SLASHED');

-- CreateEnum
CREATE TYPE "TrustTier" AS ENUM ('NONE', 'LIMITED', 'STANDARD', 'TRUSTED', 'ANCHOR');

-- CreateEnum
CREATE TYPE "NbEarnSource" AS ENUM ('EARN_VERIFICATION', 'EARN_MODERATION', 'EARN_REFERRAL', 'EARN_ANSWER', 'EARN_SERVICE', 'EARN_CONTENT', 'GENESIS_GRANT');

-- CreateEnum
CREATE TYPE "NbBucket" AS ENUM ('PURCHASED', 'EARNED', 'STAKED');

-- CreateEnum
CREATE TYPE "NbEarningStatus" AS ENUM ('PENDING', 'GRANTED', 'PARTIAL', 'REFUSED');

-- CreateEnum
CREATE TYPE "NbAnchorStatus" AS ENUM ('PENDING', 'ANCHORED', 'FAILED');

-- CreateEnum
CREATE TYPE "ProfessionCategory" AS ENUM ('HEALTH', 'LAW', 'ENGINEERING', 'EDUCATION', 'FINANCE', 'TRADES', 'BUSINESS', 'AGRICULTURE', 'PUBLIC_SERVICE', 'STUDENT', 'OTHER');

-- CreateEnum
CREATE TYPE "CredentialStatus" AS ENUM ('DRAFT', 'PENDING', 'APPROVED', 'REJECTED', 'EXPIRED', 'REVOKED');

-- CreateEnum
CREATE TYPE "EmploymentStatus" AS ENUM ('PENDING', 'ACTIVE', 'ON_LEAVE', 'ENDED');

-- CreateEnum
CREATE TYPE "InstitutionVerificationStatus" AS ENUM ('UNVERIFIED', 'PENDING', 'VERIFIED', 'REJECTED');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "InstitutionType" ADD VALUE 'SCHOOL';
ALTER TYPE "InstitutionType" ADD VALUE 'COURT';
ALTER TYPE "InstitutionType" ADD VALUE 'LAW_FIRM';
ALTER TYPE "InstitutionType" ADD VALUE 'COMPANY';
ALTER TYPE "InstitutionType" ADD VALUE 'BANK';
ALTER TYPE "InstitutionType" ADD VALUE 'COOPERATIVE';
ALTER TYPE "InstitutionType" ADD VALUE 'GOVERNMENT_AGENCY';
ALTER TYPE "InstitutionType" ADD VALUE 'REGULATOR';

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "WalletLedgerEntryType" ADD VALUE 'NB_EARN';
ALTER TYPE "WalletLedgerEntryType" ADD VALUE 'NB_PURCHASE';
ALTER TYPE "WalletLedgerEntryType" ADD VALUE 'NB_REDEEM';
ALTER TYPE "WalletLedgerEntryType" ADD VALUE 'NB_STAKE';
ALTER TYPE "WalletLedgerEntryType" ADD VALUE 'NB_STAKE_RELEASE';
ALTER TYPE "WalletLedgerEntryType" ADD VALUE 'NB_STAKE_SLASH';
ALTER TYPE "WalletLedgerEntryType" ADD VALUE 'NB_FEE_BURN';

-- AlterTable
ALTER TABLE "institutions" ADD COLUMN     "city" TEXT,
ADD COLUMN     "district" TEXT,
ADD COLUMN     "registration_number" TEXT,
ADD COLUMN     "verification_status" "InstitutionVerificationStatus" NOT NULL DEFAULT 'UNVERIFIED',
ADD COLUMN     "verified_at" TIMESTAMP(3),
ADD COLUMN     "verified_by_id" TEXT;

-- AlterTable
ALTER TABLE "verification_applications" ADD COLUMN     "category" "ProfessionCategory";

-- CreateTable
CREATE TABLE "passkey_credentials" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "credential_id" TEXT NOT NULL,
    "public_key" TEXT NOT NULL,
    "algorithm" INTEGER NOT NULL DEFAULT -7,
    "sign_count" BIGINT NOT NULL DEFAULT 0,
    "transports" TEXT,
    "aaguid" TEXT,
    "backup_eligible" BOOLEAN NOT NULL DEFAULT false,
    "backup_state" BOOLEAN NOT NULL DEFAULT false,
    "nickname" TEXT,
    "last_used_at" TIMESTAMP(3),
    "revoked_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "passkey_credentials_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "device_bindings" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "device_hash" TEXT NOT NULL,
    "platform" "DevicePlatform" NOT NULL DEFAULT 'UNKNOWN',
    "label" TEXT,
    "user_agent" TEXT,
    "first_seen_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "last_seen_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "trusted_at" TIMESTAMP(3),
    "revoked_at" TIMESTAMP(3),
    "revoke_reason" TEXT,

    CONSTRAINT "device_bindings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "invite_edges" (
    "id" TEXT NOT NULL,
    "inviter_id" TEXT NOT NULL,
    "invitee_id" TEXT,
    "code" TEXT NOT NULL,
    "status" "InviteStatus" NOT NULL DEFAULT 'PENDING',
    "stake_at_risk_minor" BIGINT NOT NULL DEFAULT 0,
    "slashed_minor" BIGINT NOT NULL DEFAULT 0,
    "note" TEXT,
    "accepted_at" TIMESTAMP(3),
    "slashed_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "invite_edges_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "stake_accounts" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "balance_minor" BIGINT NOT NULL DEFAULT 0,
    "slashed_minor" BIGINT NOT NULL DEFAULT 0,
    "status" "StakeStatus" NOT NULL DEFAULT 'ACTIVE',
    "locked_at" TIMESTAMP(3),
    "released_at" TIMESTAMP(3),
    "last_slashed_at" TIMESTAMP(3),
    "last_slashed_reason" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "stake_accounts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "trust_scores" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "score" INTEGER NOT NULL DEFAULT 0,
    "tier" "TrustTier" NOT NULL DEFAULT 'NONE',
    "components" JSONB,
    "account_age_days" INTEGER NOT NULL DEFAULT 0,
    "computed_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "trust_scores_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "nb_treasuries" (
    "id" TEXT NOT NULL,
    "scope" TEXT NOT NULL DEFAULT 'GLOBAL',
    "currency" TEXT NOT NULL DEFAULT 'RWF',
    "float_minor" BIGINT NOT NULL DEFAULT 0,
    "revenue_reserve_minor" BIGINT NOT NULL DEFAULT 0,
    "purchased_outstanding_minor" BIGINT NOT NULL DEFAULT 0,
    "earned_outstanding_minor" BIGINT NOT NULL DEFAULT 0,
    "staked_minor" BIGINT NOT NULL DEFAULT 0,
    "total_issued_earned_minor" BIGINT NOT NULL DEFAULT 0,
    "total_redeemed_minor" BIGINT NOT NULL DEFAULT 0,
    "total_fees_burned_minor" BIGINT NOT NULL DEFAULT 0,
    "trailing_30d_revenue_minor" BIGINT NOT NULL DEFAULT 0,
    "version" INTEGER NOT NULL DEFAULT 0,
    "last_reconciled_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "nb_treasuries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "nb_issuance_policies" (
    "id" TEXT NOT NULL,
    "label" TEXT NOT NULL DEFAULT 'PILOT',
    "active" BOOLEAN NOT NULL DEFAULT true,
    "peg" DECIMAL(18,4) NOT NULL DEFAULT 1,
    "coverage_months" DECIMAL(6,2) NOT NULL DEFAULT 6,
    "daily_issuance_cap_minor" BIGINT NOT NULL DEFAULT 200000,
    "per_user_daily_cap_minor" BIGINT NOT NULL DEFAULT 5000,
    "min_stake_minor" BIGINT NOT NULL DEFAULT 50000,
    "platform_fee_bps" INTEGER NOT NULL DEFAULT 10,
    "redemption_fee_bps" INTEGER NOT NULL DEFAULT 50,
    "genesis_pool_minor" BIGINT NOT NULL DEFAULT 0,
    "genesis_remaining_minor" BIGINT NOT NULL DEFAULT 0,
    "effective_from" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "nb_issuance_policies_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "nb_earning_events" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "source" "NbEarnSource" NOT NULL,
    "work_ref" TEXT NOT NULL,
    "idempotency_key" TEXT NOT NULL,
    "amount_requested_minor" BIGINT NOT NULL,
    "amount_granted_minor" BIGINT NOT NULL DEFAULT 0,
    "status" "NbEarningStatus" NOT NULL DEFAULT 'PENDING',
    "refus_reason" TEXT,
    "bucket" "NbBucket" NOT NULL DEFAULT 'EARNED',
    "policy_label" TEXT,
    "state_snapshot" JSONB,
    "issued_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "nb_earning_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "nb_anchor_manifests" (
    "id" TEXT NOT NULL,
    "anchor_date" DATE NOT NULL,
    "entry_count" INTEGER NOT NULL,
    "root" TEXT NOT NULL,
    "algorithm" TEXT NOT NULL DEFAULT 'sha256-merkle',
    "status" "NbAnchorStatus" NOT NULL DEFAULT 'PENDING',
    "proof_ref" TEXT,
    "anchored_at" TIMESTAMP(3),
    "failure_note" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "nb_anchor_manifests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "credentials" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "category" "ProfessionCategory" NOT NULL,
    "title" TEXT NOT NULL,
    "licensing_body" TEXT,
    "licence_number" TEXT,
    "jurisdiction" TEXT NOT NULL,
    "issued_at" TIMESTAMP(3),
    "expires_at" TIMESTAMP(3),
    "evidence_url" TEXT,
    "status" "CredentialStatus" NOT NULL DEFAULT 'PENDING',
    "public_summary" TEXT,
    "reviewer_id" TEXT,
    "reviewed_at" TIMESTAMP(3),
    "review_note" TEXT,
    "revoked_at" TIMESTAMP(3),
    "revoked_reason" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "credentials_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "employments" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "institution_id" TEXT,
    "institution_name" TEXT NOT NULL,
    "role_title" TEXT NOT NULL,
    "department" TEXT,
    "category" "ProfessionCategory" NOT NULL,
    "status" "EmploymentStatus" NOT NULL DEFAULT 'PENDING',
    "country_code" TEXT NOT NULL,
    "district" TEXT,
    "city" TEXT,
    "started_at" TIMESTAMP(3) NOT NULL,
    "ended_at" TIMESTAMP(3),
    "verified_at" TIMESTAMP(3),
    "verified_by_id" TEXT,
    "confirmation_ref" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "employments_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "passkey_credentials_credential_id_key" ON "passkey_credentials"("credential_id");

-- CreateIndex
CREATE INDEX "passkey_credentials_user_id_idx" ON "passkey_credentials"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "device_bindings_device_hash_key" ON "device_bindings"("device_hash");

-- CreateIndex
CREATE INDEX "device_bindings_user_id_idx" ON "device_bindings"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "invite_edges_invitee_id_key" ON "invite_edges"("invitee_id");

-- CreateIndex
CREATE UNIQUE INDEX "invite_edges_code_key" ON "invite_edges"("code");

-- CreateIndex
CREATE INDEX "invite_edges_inviter_id_status_idx" ON "invite_edges"("inviter_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "stake_accounts_user_id_key" ON "stake_accounts"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "trust_scores_user_id_key" ON "trust_scores"("user_id");

-- CreateIndex
CREATE INDEX "trust_scores_score_idx" ON "trust_scores"("score");

-- CreateIndex
CREATE UNIQUE INDEX "nb_treasuries_scope_key" ON "nb_treasuries"("scope");

-- CreateIndex
CREATE UNIQUE INDEX "nb_issuance_policies_label_key" ON "nb_issuance_policies"("label");

-- CreateIndex
CREATE UNIQUE INDEX "nb_earning_events_idempotency_key_key" ON "nb_earning_events"("idempotency_key");

-- CreateIndex
CREATE INDEX "nb_earning_events_user_id_created_at_idx" ON "nb_earning_events"("user_id", "created_at");

-- CreateIndex
CREATE INDEX "nb_earning_events_source_created_at_idx" ON "nb_earning_events"("source", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "nb_earning_events_user_id_source_work_ref_key" ON "nb_earning_events"("user_id", "source", "work_ref");

-- CreateIndex
CREATE UNIQUE INDEX "nb_anchor_manifests_anchor_date_key" ON "nb_anchor_manifests"("anchor_date");

-- CreateIndex
CREATE INDEX "nb_anchor_manifests_status_idx" ON "nb_anchor_manifests"("status");

-- CreateIndex
CREATE INDEX "credentials_user_id_status_idx" ON "credentials"("user_id", "status");

-- CreateIndex
CREATE INDEX "credentials_category_jurisdiction_status_idx" ON "credentials"("category", "jurisdiction", "status");

-- CreateIndex
CREATE UNIQUE INDEX "credentials_user_id_category_title_jurisdiction_key" ON "credentials"("user_id", "category", "title", "jurisdiction");

-- CreateIndex
CREATE INDEX "employments_user_id_status_idx" ON "employments"("user_id", "status");

-- CreateIndex
CREATE INDEX "employments_institution_id_status_idx" ON "employments"("institution_id", "status");

-- CreateIndex
CREATE INDEX "employments_country_code_category_status_idx" ON "employments"("country_code", "category", "status");

-- CreateIndex
CREATE INDEX "institutions_verification_status_idx" ON "institutions"("verification_status");

-- AddForeignKey
ALTER TABLE "passkey_credentials" ADD CONSTRAINT "passkey_credentials_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "device_bindings" ADD CONSTRAINT "device_bindings_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "invite_edges" ADD CONSTRAINT "invite_edges_inviter_id_fkey" FOREIGN KEY ("inviter_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "invite_edges" ADD CONSTRAINT "invite_edges_invitee_id_fkey" FOREIGN KEY ("invitee_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stake_accounts" ADD CONSTRAINT "stake_accounts_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "trust_scores" ADD CONSTRAINT "trust_scores_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "nb_earning_events" ADD CONSTRAINT "nb_earning_events_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "credentials" ADD CONSTRAINT "credentials_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "credentials" ADD CONSTRAINT "credentials_reviewer_id_fkey" FOREIGN KEY ("reviewer_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "employments" ADD CONSTRAINT "employments_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "employments" ADD CONSTRAINT "employments_institution_id_fkey" FOREIGN KEY ("institution_id") REFERENCES "institutions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "employments" ADD CONSTRAINT "employments_verified_by_id_fkey" FOREIGN KEY ("verified_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
