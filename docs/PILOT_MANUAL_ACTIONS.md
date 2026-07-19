# NotsipBook Pilot Manual Actions

Last updated: 2026-07-19.

Automation should continue until a provider explicitly requires interactive identity, security, payment, or legal approval.

## Current Human Gates

### Railway

The authenticated Railway account reports that its trial expired and blocks service creation.

User action:

1. Open the linked Railway workspace.
2. Select the lowest suitable plan or approve the required billing method.
3. Confirm the `faithful-generosity` project can create services.
4. Return without sharing card or account credentials.

Automation resumes by creating the wallet and worker services, importing secrets from the ignored production environment, deploying all services, and switching Vercel to the Railway API.

### Cloudflare

Wrangler is installed but unauthenticated. Browser automation reaches Cloudflare, but Cloudflare stops at its interactive security-verification challenge.

User action:

1. Complete the Cloudflare security-verification challenge in the opened browser.
2. Sign in to the account that controls the pilot domain.
3. Run or approve `wrangler login` when requested.
4. Return after the CLI login succeeds.

Automation resumes by creating and testing the private R2 bucket, then configuring DNS and HTTPS if the domain zone is present.

### Sentry

Sentry CLI is installed but has no authentication token.

User action:

1. Sign in to Sentry.
2. Complete any OAuth, CAPTCHA, or email verification.
3. Authenticate `sentry-cli` without pasting the token into chat.

Automation resumes by creating the Next.js and Node projects and configuring PII-scrubbed DSNs.

The Sentry SDK hooks are already implemented and remain disabled until those DSNs are supplied.

### Metered

The account exists, but prior password-reset automation was rejected by provider security verification.

User action if still required:

1. Open the Metered dashboard login or password-reset page.
2. Complete the provider security check.
3. Sign in to the account.
4. Return without pasting the password, OTP, or recovery code.

Automation resumes by creating TURN credentials, setting provider secrets, and testing relay connectivity.

### Cloudflare DNS

DNS can be configured only if the authenticated Cloudflare account controls the chosen pilot domain. Vercel currently has no custom domains, and `notsip.book` returned NXDOMAIN on 2026-07-19. The founder must register or provide a pilot domain, add it to Cloudflare, and complete any registrar confirmation.

### Resend

Sending-domain verification may require clicking a verification email and adding DNS records. Password recovery also requires an approved deliverable recovery-address model; the current production route creates a reset token but does not send it.

### Sentry And UptimeRobot

OAuth, CAPTCHA, or email verification may require direct interaction if no authenticated CLI/API session exists.

## Verified Deployment Checks

- GitHub CI passed for production commit `1f4559f` on 2026-07-19.
- Vercel deployed that commit and the `notsipbook.vercel.app` alias is ready.
- The Vercel authentication proxy returns `401 Invalid credentials` for an invalid login rather than rejecting the canonical origin.
- A disposable registration, login, session, refresh, logout, and cleanup lifecycle passed against production.
- Neon reported 14 migrations and no pending migrations.

## Founder-Managed Pilot Workflows

- Review Rwanda pilot verification applications manually using RDMC or institutional IDs.
- Do not place license numbers, ID document contents, or reviewer notes in logs.
- Approve or reject applications through the moderator/admin review interface.
- Act as the first NotsipBook wallet agent for deposits and withdrawals.
- Reconcile every manual cash/mobile-money movement against wallet ledger entries.
- Do not automate real-money rails until KYC/AML, disputes, reporting, and partner responsibilities are approved.

## Product And Compliance Decisions

- Define access available before verification approval.
- Approve a recovery-contact model.
- Approve legal terms, privacy policy, medical disclaimer, and data retention.
- Define wallet KYC/AML and dispute policy before expanding beyond the controlled pilot.
- Define clinical call/referral retention and recording restrictions.
- Approve load targets before broad onboarding.

## Final Pilot Commands

```bash
corepack pnpm install --frozen-lockfile
corepack pnpm db:generate
corepack pnpm test:unit
corepack pnpm validate
corepack pnpm audit --prod
corepack pnpm build
corepack pnpm ops:check:production-env -- --file .env.production
corepack pnpm db:deploy
corepack pnpm ops:health-report -- --file .env.production
corepack pnpm qa:smoke
```
