-- CreateTable
CREATE TABLE "job_postings" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "department" TEXT NOT NULL,
    "required_skills" JSONB NOT NULL DEFAULT '[]',
    "optional_skills" JSONB NOT NULL DEFAULT '[]',
    "experience_level" TEXT,
    "work_arrangement" TEXT NOT NULL DEFAULT 'remote',
    "eligible_countries" JSONB NOT NULL DEFAULT '[]',
    "pay_model" TEXT NOT NULL,
    "compensation_details" TEXT,
    "revenue_share_percentage" DOUBLE PRECISION DEFAULT 0,
    "currency" TEXT,
    "kpi_targets" JSONB NOT NULL DEFAULT '[]',
    "employment_type" TEXT NOT NULL DEFAULT 'CONTRACT',
    "job_duration" TEXT,
    "application_requirements" JSONB NOT NULL DEFAULT '[]',
    "application_deadline" TIMESTAMP(3),
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "created_by_user_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "job_postings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "job_applications" (
    "id" TEXT NOT NULL,
    "job_posting_id" TEXT NOT NULL,
    "applicant_name" TEXT NOT NULL,
    "applicant_email" TEXT NOT NULL,
    "country" TEXT,
    "skills_json" JSONB NOT NULL DEFAULT '[]',
    "experience_summary" TEXT,
    "portfolio_url" TEXT,
    "linkedin_url" TEXT,
    "resume_url" TEXT,
    "voice_note_url" TEXT,
    "preferred_languages" JSONB NOT NULL DEFAULT '[]',
    "status" TEXT NOT NULL DEFAULT 'pending',
    "reviewer_notes" TEXT,
    "reviewed_by_user_id" TEXT,
    "reviewed_at" TIMESTAMP(3),
    "trial_started_at" TIMESTAMP(3),
    "hired_at" TIMESTAMP(3),
    "rejected_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "job_applications_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "mobile_money_transactions" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "provider" TEXT NOT NULL DEFAULT 'MTN_MOMO',
    "direction" TEXT NOT NULL DEFAULT 'COLLECTION',
    "reference_id" TEXT NOT NULL,
    "external_id" TEXT NOT NULL,
    "idempotency_key" TEXT,
    "amount" DECIMAL(18,2) NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'EUR',
    "payer_msisdn" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "provider_status" TEXT,
    "failure_reason" TEXT,
    "provider_payload" JSONB,
    "callback_received_at" TIMESTAMP(3),
    "wallet_credited_at" TIMESTAMP(3),
    "completed_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "mobile_money_transactions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "job_postings_slug_key" ON "job_postings"("slug");

-- CreateIndex
CREATE INDEX "job_postings_status_created_at_idx" ON "job_postings"("status", "created_at");

-- CreateIndex
CREATE INDEX "job_applications_job_posting_id_status_created_at_idx" ON "job_applications"("job_posting_id", "status", "created_at");

-- CreateIndex
CREATE INDEX "job_applications_applicant_email_created_at_idx" ON "job_applications"("applicant_email", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "mobile_money_transactions_reference_id_key" ON "mobile_money_transactions"("reference_id");

-- CreateIndex
CREATE UNIQUE INDEX "mobile_money_transactions_external_id_key" ON "mobile_money_transactions"("external_id");

-- CreateIndex
CREATE UNIQUE INDEX "mobile_money_transactions_idempotency_key_key" ON "mobile_money_transactions"("idempotency_key");

-- CreateIndex
CREATE INDEX "mobile_money_transactions_user_id_created_at_idx" ON "mobile_money_transactions"("user_id", "created_at");

-- CreateIndex
CREATE INDEX "mobile_money_transactions_status_created_at_idx" ON "mobile_money_transactions"("status", "created_at");

-- CreateIndex
CREATE INDEX "mobile_money_transactions_payer_msisdn_created_at_idx" ON "mobile_money_transactions"("payer_msisdn", "created_at");

-- AddForeignKey
ALTER TABLE "job_applications" ADD CONSTRAINT "job_applications_job_posting_id_fkey" FOREIGN KEY ("job_posting_id") REFERENCES "job_postings"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "mobile_money_transactions" ADD CONSTRAINT "mobile_money_transactions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
