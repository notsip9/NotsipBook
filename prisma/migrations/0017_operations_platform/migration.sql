-- CreateEnum
CREATE TYPE "UserStatus" AS ENUM ('ACTIVE', 'SUSPENDED', 'DISABLED');

-- CreateEnum
CREATE TYPE "StaffStatus" AS ENUM ('ACTIVE', 'SUSPENDED', 'DISABLED');

-- CreateEnum
CREATE TYPE "AgentTier" AS ENUM ('STANDARD', 'SILVER', 'GOLD', 'DISTRIBUTOR');

-- CreateEnum
CREATE TYPE "AgentStatus" AS ENUM ('PENDING', 'ACTIVE', 'SUSPENDED', 'CLOSED');

-- CreateEnum
CREATE TYPE "AgentKycStatus" AS ENUM ('UNVERIFIED', 'PENDING', 'VERIFIED', 'REJECTED');

-- CreateEnum
CREATE TYPE "WalletOperationType" AS ENUM ('CASH_IN', 'CASH_OUT', 'FLOAT_ADJUSTMENT', 'CASH_ADJUSTMENT', 'REVERSAL');

-- CreateEnum
CREATE TYPE "WalletOperationStatus" AS ENUM ('COMPLETED', 'REVERSED');

-- CreateEnum
CREATE TYPE "AgentLiquidityBalanceType" AS ENUM ('CASH_RWF', 'FLOAT_NOTSIP');

-- CreateEnum
CREATE TYPE "AgentLiquidityEntryType" AS ENUM ('CASH_IN', 'CASH_OUT', 'FLOAT_ALLOCATION', 'CASH_ADJUSTMENT', 'REVERSAL');

-- CreateEnum
CREATE TYPE "AgentCommissionStatus" AS ENUM ('PENDING', 'PAID', 'REVERSED');

-- CreateEnum
CREATE TYPE "SupportTicketStatus" AS ENUM ('OPEN', 'IN_PROGRESS', 'WAITING_CUSTOMER', 'RESOLVED', 'CLOSED');

-- CreateEnum
CREATE TYPE "SupportTicketPriority" AS ENUM ('LOW', 'NORMAL', 'HIGH', 'URGENT');

-- CreateEnum
CREATE TYPE "ModerationActionType" AS ENUM ('WARNING', 'SUSPEND', 'UNSUSPEND', 'DISABLE', 'ENABLE');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "UserRole" ADD VALUE 'AGENT';
ALTER TYPE "UserRole" ADD VALUE 'EMPLOYEE';
ALTER TYPE "UserRole" ADD VALUE 'SUPER_ADMIN';

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "WalletLedgerEntryType" ADD VALUE 'AGENT_FLOAT';
ALTER TYPE "WalletLedgerEntryType" ADD VALUE 'AGENT_CASH';
ALTER TYPE "WalletLedgerEntryType" ADD VALUE 'REVERSAL';

-- AlterTable
ALTER TABLE "users" ADD COLUMN     "status" "UserStatus" NOT NULL DEFAULT 'ACTIVE',
ADD COLUMN     "status_reason" TEXT,
ADD COLUMN     "suspended_until" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "wallet_ledger_entries" ADD COLUMN     "operation_id" TEXT;

-- CreateTable
CREATE TABLE "staff_profiles" (
    "user_id" TEXT NOT NULL,
    "employee_code" TEXT NOT NULL,
    "title" TEXT,
    "department" TEXT,
    "status" "StaffStatus" NOT NULL DEFAULT 'ACTIVE',
    "permissions" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "supervisor_id" TEXT,
    "hired_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "staff_profiles_pkey" PRIMARY KEY ("user_id")
);

-- CreateTable
CREATE TABLE "commission_plans" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "deposit_bps" INTEGER NOT NULL DEFAULT 0,
    "withdrawal_bps" INTEGER NOT NULL DEFAULT 0,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "created_by_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "commission_plans_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "agent_profiles" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "agent_code" TEXT NOT NULL,
    "business_name" TEXT NOT NULL,
    "shop_name" TEXT,
    "phone_number" TEXT,
    "country_code" TEXT NOT NULL DEFAULT 'RW',
    "district" TEXT,
    "sector" TEXT,
    "cell" TEXT,
    "address" TEXT,
    "tier" "AgentTier" NOT NULL DEFAULT 'STANDARD',
    "status" "AgentStatus" NOT NULL DEFAULT 'PENDING',
    "kyc_status" "AgentKycStatus" NOT NULL DEFAULT 'UNVERIFIED',
    "supervisor_agent_id" TEXT,
    "commission_plan_id" TEXT,
    "created_by_id" TEXT,
    "approved_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "agent_profiles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "agent_liquidity_accounts" (
    "id" TEXT NOT NULL,
    "agent_id" TEXT NOT NULL,
    "cash_balance_rwf" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "float_balance_notsip" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "agent_liquidity_accounts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "wallet_operations" (
    "id" TEXT NOT NULL,
    "reference" TEXT NOT NULL,
    "type" "WalletOperationType" NOT NULL,
    "status" "WalletOperationStatus" NOT NULL DEFAULT 'COMPLETED',
    "agent_id" TEXT,
    "customer_id" TEXT,
    "customer_wallet_id" TEXT,
    "initiated_by_id" TEXT NOT NULL,
    "client_request_id" TEXT,
    "original_operation_id" TEXT,
    "reversed_by_id" TEXT,
    "amount_notsip" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "cash_amount_rwf" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "fee_notsip" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "commission_notsip" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "external_reference" TEXT,
    "note" TEXT,
    "metadata" JSONB NOT NULL DEFAULT '{}',
    "reversed_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "wallet_operations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "agent_liquidity_entries" (
    "id" TEXT NOT NULL,
    "agent_id" TEXT NOT NULL,
    "operation_id" TEXT,
    "balance_type" "AgentLiquidityBalanceType" NOT NULL,
    "direction" "WalletLedgerDirection" NOT NULL,
    "entry_type" "AgentLiquidityEntryType" NOT NULL,
    "amount" DECIMAL(18,2) NOT NULL,
    "balance_after" DECIMAL(18,2) NOT NULL,
    "metadata" JSONB NOT NULL DEFAULT '{}',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "agent_liquidity_entries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "agent_commission_entries" (
    "id" TEXT NOT NULL,
    "agent_id" TEXT NOT NULL,
    "operation_id" TEXT NOT NULL,
    "amount_notsip" DECIMAL(18,2) NOT NULL,
    "status" "AgentCommissionStatus" NOT NULL DEFAULT 'PENDING',
    "paid_at" TIMESTAMP(3),
    "metadata" JSONB NOT NULL DEFAULT '{}',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "agent_commission_entries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "support_tickets" (
    "id" TEXT NOT NULL,
    "reference" TEXT NOT NULL,
    "created_by_id" TEXT NOT NULL,
    "customer_id" TEXT,
    "assigned_to_id" TEXT,
    "subject" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "status" "SupportTicketStatus" NOT NULL DEFAULT 'OPEN',
    "priority" "SupportTicketPriority" NOT NULL DEFAULT 'NORMAL',
    "resolved_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "support_tickets_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "support_ticket_messages" (
    "id" TEXT NOT NULL,
    "ticket_id" TEXT NOT NULL,
    "author_id" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "internal" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "support_ticket_messages_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "moderation_actions" (
    "id" TEXT NOT NULL,
    "actor_id" TEXT NOT NULL,
    "target_user_id" TEXT NOT NULL,
    "type" "ModerationActionType" NOT NULL,
    "reason" TEXT NOT NULL,
    "expires_at" TIMESTAMP(3),
    "metadata" JSONB NOT NULL DEFAULT '{}',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "moderation_actions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "staff_profiles_employee_code_key" ON "staff_profiles"("employee_code");

-- CreateIndex
CREATE INDEX "staff_profiles_status_department_idx" ON "staff_profiles"("status", "department");

-- CreateIndex
CREATE INDEX "staff_profiles_supervisor_id_idx" ON "staff_profiles"("supervisor_id");

-- CreateIndex
CREATE UNIQUE INDEX "commission_plans_name_key" ON "commission_plans"("name");

-- CreateIndex
CREATE INDEX "commission_plans_active_created_at_idx" ON "commission_plans"("active", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "agent_profiles_user_id_key" ON "agent_profiles"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "agent_profiles_agent_code_key" ON "agent_profiles"("agent_code");

-- CreateIndex
CREATE INDEX "agent_profiles_status_kyc_status_idx" ON "agent_profiles"("status", "kyc_status");

-- CreateIndex
CREATE INDEX "agent_profiles_tier_status_idx" ON "agent_profiles"("tier", "status");

-- CreateIndex
CREATE INDEX "agent_profiles_supervisor_agent_id_idx" ON "agent_profiles"("supervisor_agent_id");

-- CreateIndex
CREATE INDEX "agent_profiles_commission_plan_id_idx" ON "agent_profiles"("commission_plan_id");

-- CreateIndex
CREATE UNIQUE INDEX "agent_liquidity_accounts_agent_id_key" ON "agent_liquidity_accounts"("agent_id");

-- CreateIndex
CREATE INDEX "agent_liquidity_accounts_float_balance_notsip_idx" ON "agent_liquidity_accounts"("float_balance_notsip");

-- CreateIndex
CREATE UNIQUE INDEX "wallet_operations_reference_key" ON "wallet_operations"("reference");

-- CreateIndex
CREATE UNIQUE INDEX "wallet_operations_original_operation_id_key" ON "wallet_operations"("original_operation_id");

-- CreateIndex
CREATE UNIQUE INDEX "wallet_operations_initiated_by_id_client_request_id_key" ON "wallet_operations"("initiated_by_id", "client_request_id");

-- CreateIndex
CREATE INDEX "wallet_operations_agent_id_created_at_idx" ON "wallet_operations"("agent_id", "created_at");

-- CreateIndex
CREATE INDEX "wallet_operations_customer_id_created_at_idx" ON "wallet_operations"("customer_id", "created_at");

-- CreateIndex
CREATE INDEX "wallet_operations_type_status_created_at_idx" ON "wallet_operations"("type", "status", "created_at");

-- CreateIndex
CREATE INDEX "wallet_operations_initiated_by_id_created_at_idx" ON "wallet_operations"("initiated_by_id", "created_at");

-- CreateIndex
CREATE INDEX "agent_liquidity_entries_agent_id_balance_type_created_at_idx" ON "agent_liquidity_entries"("agent_id", "balance_type", "created_at");

-- CreateIndex
CREATE INDEX "agent_liquidity_entries_operation_id_idx" ON "agent_liquidity_entries"("operation_id");

-- CreateIndex
CREATE UNIQUE INDEX "agent_commission_entries_operation_id_key" ON "agent_commission_entries"("operation_id");

-- CreateIndex
CREATE INDEX "agent_commission_entries_agent_id_status_created_at_idx" ON "agent_commission_entries"("agent_id", "status", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "support_tickets_reference_key" ON "support_tickets"("reference");

-- CreateIndex
CREATE INDEX "support_tickets_status_priority_created_at_idx" ON "support_tickets"("status", "priority", "created_at");

-- CreateIndex
CREATE INDEX "support_tickets_customer_id_created_at_idx" ON "support_tickets"("customer_id", "created_at");

-- CreateIndex
CREATE INDEX "support_tickets_assigned_to_id_status_idx" ON "support_tickets"("assigned_to_id", "status");

-- CreateIndex
CREATE INDEX "support_ticket_messages_ticket_id_created_at_idx" ON "support_ticket_messages"("ticket_id", "created_at");

-- CreateIndex
CREATE INDEX "support_ticket_messages_author_id_created_at_idx" ON "support_ticket_messages"("author_id", "created_at");

-- CreateIndex
CREATE INDEX "moderation_actions_target_user_id_created_at_idx" ON "moderation_actions"("target_user_id", "created_at");

-- CreateIndex
CREATE INDEX "moderation_actions_actor_id_created_at_idx" ON "moderation_actions"("actor_id", "created_at");

-- CreateIndex
CREATE INDEX "moderation_actions_type_created_at_idx" ON "moderation_actions"("type", "created_at");

-- CreateIndex
CREATE INDEX "users_role_status_idx" ON "users"("role", "status");

-- CreateIndex
CREATE INDEX "wallet_ledger_entries_operation_id_idx" ON "wallet_ledger_entries"("operation_id");

-- AddForeignKey
ALTER TABLE "staff_profiles" ADD CONSTRAINT "staff_profiles_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "staff_profiles" ADD CONSTRAINT "staff_profiles_supervisor_id_fkey" FOREIGN KEY ("supervisor_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "commission_plans" ADD CONSTRAINT "commission_plans_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "agent_profiles" ADD CONSTRAINT "agent_profiles_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "agent_profiles" ADD CONSTRAINT "agent_profiles_supervisor_agent_id_fkey" FOREIGN KEY ("supervisor_agent_id") REFERENCES "agent_profiles"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "agent_profiles" ADD CONSTRAINT "agent_profiles_commission_plan_id_fkey" FOREIGN KEY ("commission_plan_id") REFERENCES "commission_plans"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "agent_profiles" ADD CONSTRAINT "agent_profiles_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "agent_liquidity_accounts" ADD CONSTRAINT "agent_liquidity_accounts_agent_id_fkey" FOREIGN KEY ("agent_id") REFERENCES "agent_profiles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "wallet_operations" ADD CONSTRAINT "wallet_operations_agent_id_fkey" FOREIGN KEY ("agent_id") REFERENCES "agent_profiles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "wallet_operations" ADD CONSTRAINT "wallet_operations_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "wallet_operations" ADD CONSTRAINT "wallet_operations_customer_wallet_id_fkey" FOREIGN KEY ("customer_wallet_id") REFERENCES "wallet_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "wallet_operations" ADD CONSTRAINT "wallet_operations_initiated_by_id_fkey" FOREIGN KEY ("initiated_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "wallet_operations" ADD CONSTRAINT "wallet_operations_original_operation_id_fkey" FOREIGN KEY ("original_operation_id") REFERENCES "wallet_operations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "wallet_operations" ADD CONSTRAINT "wallet_operations_reversed_by_id_fkey" FOREIGN KEY ("reversed_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "agent_liquidity_entries" ADD CONSTRAINT "agent_liquidity_entries_agent_id_fkey" FOREIGN KEY ("agent_id") REFERENCES "agent_profiles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "agent_liquidity_entries" ADD CONSTRAINT "agent_liquidity_entries_operation_id_fkey" FOREIGN KEY ("operation_id") REFERENCES "wallet_operations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "agent_commission_entries" ADD CONSTRAINT "agent_commission_entries_agent_id_fkey" FOREIGN KEY ("agent_id") REFERENCES "agent_profiles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "agent_commission_entries" ADD CONSTRAINT "agent_commission_entries_operation_id_fkey" FOREIGN KEY ("operation_id") REFERENCES "wallet_operations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "wallet_ledger_entries" ADD CONSTRAINT "wallet_ledger_entries_operation_id_fkey" FOREIGN KEY ("operation_id") REFERENCES "wallet_operations"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "support_tickets" ADD CONSTRAINT "support_tickets_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "support_tickets" ADD CONSTRAINT "support_tickets_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "support_tickets" ADD CONSTRAINT "support_tickets_assigned_to_id_fkey" FOREIGN KEY ("assigned_to_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "support_ticket_messages" ADD CONSTRAINT "support_ticket_messages_ticket_id_fkey" FOREIGN KEY ("ticket_id") REFERENCES "support_tickets"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "support_ticket_messages" ADD CONSTRAINT "support_ticket_messages_author_id_fkey" FOREIGN KEY ("author_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "moderation_actions" ADD CONSTRAINT "moderation_actions_actor_id_fkey" FOREIGN KEY ("actor_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "moderation_actions" ADD CONSTRAINT "moderation_actions_target_user_id_fkey" FOREIGN KEY ("target_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
