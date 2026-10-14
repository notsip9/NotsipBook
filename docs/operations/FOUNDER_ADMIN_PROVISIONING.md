# Founder admin provisioning (one-time operator procedure)

This script creates or promotes the explicitly configured founder account to `SUPER_ADMIN`, rotates its password, revokes existing refresh sessions when promoting an existing account, and writes an audit event. It is deliberately not exposed as a public HTTP endpoint and must never be run as part of normal application startup or deployment.

## Run only from a trusted operator shell

1. Confirm the target production database and take/verify a recent database backup.
2. Set the four environment variables in a private shell/session (do not put values in source control, CI logs, issue comments, or chat):
   - `CONFIRM_FOUNDER_ADMIN_PROVISIONING=YES`
   - `FOUNDER_ADMIN_EMAIL` — the founder-owned email
   - `FOUNDER_ADMIN_USERNAME` — a unique 3–32 character username
   - `FOUNDER_ADMIN_PASSWORD` — a unique password of at least 14 characters
3. Ensure the environment also has the normal application database and JWT environment variables needed by the existing security module.
4. From the repository root, run `pnpm exec tsx scripts/ops/provision-founder-admin.ts` exactly once.
5. Verify the reported action and user ID, then log in through the normal login page and confirm the account has `SUPER_ADMIN` permissions. Rotate the password again if it was exposed to shell history or logs.
6. Remove the four temporary provisioning variables immediately after execution.

The script is idempotent in the sense that rerunning it for the same email rotates the password and revokes active sessions; treat every run as a sensitive credential reset. It refuses to take over a username belonging to a different email. It never prints the supplied password or its hash.

Do not use demo/QA seed scripts against production. This script does not disable public registration or alter other users' roles. MFA should be enabled for the founder account if/when the platform's authentication stack supports it.
