DO $$
BEGIN
  CREATE TYPE "VerificationApplicantType" AS ENUM (
    'CLINICIAN',
    'STUDENT',
    'INSTITUTION',
    'INSTITUTION_STAFF',
    'HEALTH_WORKER',
    'OTHER'
  );
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
  CREATE TYPE "VerificationStatus" AS ENUM (
    'UNVERIFIED',
    'PENDING',
    'NEEDS_MORE_INFO',
    'APPROVED',
    'REJECTED',
    'REVOKED'
  );
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
  CREATE TYPE "VerificationDocumentType" AS ENUM (
    'LICENSE',
    'STUDENT_ID',
    'INSTITUTION_LETTER',
    'GOVERNMENT_ID',
    'DIPLOMA',
    'EMPLOYMENT_LETTER',
    'OTHER'
  );
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
  CREATE TYPE "InstitutionType" AS ENUM (
    'HOSPITAL',
    'CLINIC',
    'MINISTRY',
    'UNIVERSITY',
    'MEDICAL_SCHOOL',
    'NGO',
    'PHARMACY',
    'PROFESSIONAL_COUNCIL',
    'OTHER'
  );
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

ALTER TABLE users
  ADD COLUMN IF NOT EXISTS account_type "VerificationApplicantType",
  ADD COLUMN IF NOT EXISTS verification_status "VerificationStatus" NOT NULL DEFAULT 'UNVERIFIED',
  ADD COLUMN IF NOT EXISTS verified_at TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS verified_by_id TEXT,
  ADD COLUMN IF NOT EXISTS verified_credential_summary TEXT;

CREATE INDEX IF NOT EXISTS users_verification_status_idx
  ON users(verification_status);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'users_verified_by_id_fkey'
  ) THEN
    ALTER TABLE users
      ADD CONSTRAINT users_verified_by_id_fkey
      FOREIGN KEY (verified_by_id) REFERENCES users(id)
      ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS institutions (
  id TEXT NOT NULL,
  name TEXT NOT NULL,
  type "InstitutionType" NOT NULL,
  country_code TEXT NOT NULL,
  authority_name TEXT,
  website_url TEXT,
  created_by_id TEXT,
  created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP(3) NOT NULL,

  CONSTRAINT institutions_pkey PRIMARY KEY (id),
  CONSTRAINT institutions_created_by_id_fkey FOREIGN KEY (created_by_id) REFERENCES users(id) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT institutions_name_country_type_key UNIQUE (name, country_code, type)
);

CREATE INDEX IF NOT EXISTS institutions_country_code_type_idx
  ON institutions(country_code, type);

CREATE TABLE IF NOT EXISTS verification_applications (
  id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  applicant_type "VerificationApplicantType" NOT NULL,
  status "VerificationStatus" NOT NULL DEFAULT 'PENDING',
  country_code TEXT NOT NULL,
  full_name TEXT NOT NULL,
  profession TEXT,
  license_number TEXT,
  licensing_authority TEXT,
  institution_id TEXT,
  institution_name TEXT,
  institution_type "InstitutionType",
  student_id TEXT,
  program_name TEXT,
  expected_graduation_date TIMESTAMP(3),
  applicant_note TEXT,
  reviewer_note TEXT,
  verified_credential_summary TEXT,
  submitted_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  reviewed_at TIMESTAMP(3),
  reviewed_by_id TEXT,
  created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP(3) NOT NULL,

  CONSTRAINT verification_applications_pkey PRIMARY KEY (id),
  CONSTRAINT verification_applications_user_id_fkey FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT verification_applications_institution_id_fkey FOREIGN KEY (institution_id) REFERENCES institutions(id) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT verification_applications_reviewed_by_id_fkey FOREIGN KEY (reviewed_by_id) REFERENCES users(id) ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS verification_applications_user_id_status_submitted_at_idx
  ON verification_applications(user_id, status, submitted_at);

CREATE INDEX IF NOT EXISTS verification_applications_status_submitted_at_idx
  ON verification_applications(status, submitted_at);

CREATE INDEX IF NOT EXISTS verification_applications_country_code_applicant_type_idx
  ON verification_applications(country_code, applicant_type);

CREATE TABLE IF NOT EXISTS verification_application_documents (
  id TEXT NOT NULL,
  application_id TEXT NOT NULL,
  media_object_id TEXT,
  document_type "VerificationDocumentType" NOT NULL,
  label TEXT NOT NULL,
  url TEXT NOT NULL,
  created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT verification_application_documents_pkey PRIMARY KEY (id),
  CONSTRAINT verification_application_documents_application_id_fkey FOREIGN KEY (application_id) REFERENCES verification_applications(id) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT verification_application_documents_media_object_id_fkey FOREIGN KEY (media_object_id) REFERENCES media_objects(id) ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS verification_application_documents_application_id_idx
  ON verification_application_documents(application_id);

CREATE INDEX IF NOT EXISTS verification_application_documents_media_object_id_idx
  ON verification_application_documents(media_object_id);
