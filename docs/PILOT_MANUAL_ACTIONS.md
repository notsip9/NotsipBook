# NotsipBook Pilot Manual Actions

> **Status note — 2026-11-07.** The provider actions below were recorded in July 2026. The canonical site is now live on the new Vercel project and the production dependency audit/build are green on `main`. The current operational blockers are the production wallet 503 (#36) and the remaining release-gate items in #26. Re-check provider state before repeating an older manual action; do not assume the historical gates below are still present.

Last updated: 2026-07-19.

Automation should continue until a provider explicitly requires interactive identity, security, payment, or legal approval.

## Current Human Gates

### Railway

The authenticated Railway account reports that its trial expired and blocks service creation.

User action:

1. Open the linked Railway workspace.
2. Open the plan selector and choose `Free` if the account offers it.
3. If `Free` is unavailable and Railway offers only a paid plan, stop before confirming payment and report the exact plans shown.
4. Confirm the `faithful-generosity` project can create services.
5. Return without sharing card or account credentials.

Direct project URL: `https://railway.com/project/c372d48f-1c44-4fad-9a5c-111aaf0b8386`

Automation resumes by reconnecting the API source to `main`, creating the wallet and worker services, importing secrets from the ignored production environment, deploying all services, and switching Vercel to the Railway API.

### Cloudflare

Wrangler is installed but unauthenticated. Browser automation reaches Cloudflare, but Cloudflare stops at its interactive security-verification challenge.

User action:

1. Complete the Cloudflare security-verification challenge in the opened browser.
2. Sign in to the account that controls the pilot domain.
3. Go to `Storage & databases` -> `R2` -> `Overview`.
4. Complete the R2 subscription checkout using Standard storage. The current pilot inventory is empty and intended to remain within the free allowance.
5. Return after the R2 overview is accessible. Do not create or paste API credentials.

Direct dashboard URL: `https://dash.cloudflare.com/`

Automation resumes by authenticating Wrangler, creating and testing the private R2 bucket and scoped credentials, then configuring DNS and HTTPS if the domain zone is present.

### Sentry

Sentry CLI is installed but has no authentication token.

User action:

1. Sign in to Sentry.
2. Select the free Developer plan and decline paid trials or add-ons.
3. Complete any OAuth, CAPTCHA, or email verification.
4. Return after the organization dashboard is accessible.

Direct login URL: `https://sentry.io/auth/login/`

Automation resumes by creating the Next.js and Node projects, configuring PII-scrubbed DSNs, and enabling source-map uploads through provider secret stores.

The Sentry SDK hooks are already implemented and remain disabled until those DSNs are supplied.

### Metered

The account exists, but prior password-reset automation was rejected by provider security verification.

User action if still required:

1. Open the Metered dashboard login or password-reset page.
2. Complete the provider security check.
3. Sign in and select the free TURN plan only.
4. Return when the TURN dashboard is accessible without creating or pasting credentials.

Direct login URL: `https://dashboard.metered.ca/login`

Automation resumes by creating TURN credentials, setting provider secrets, and testing relay connectivity.

### UptimeRobot

No authenticated API or browser session exists.

User action:

1. Open the UptimeRobot login page.
2. Sign in or create the account on the Free plan.
3. Complete any OAuth, CAPTCHA, or email verification.
4. Return when the dashboard is accessible. Do not create monitors manually.

Direct login URL: `https://dashboard.uptimerobot.com/login`

Automation resumes by creating the frontend and API health monitors.

### Cloudflare DNS

DNS can be configured only if the authenticated Cloudflare account controls the chosen pilot domain. Vercel currently has no custom domains, and `notsip.book` returned NXDOMAIN on 2026-07-19. The founder must register or provide a pilot domain, add it to Cloudflare, and complete any registrar confirmation.

### Resend

Sending-domain verification may require clicking a verification email and adding DNS records. Password recovery also requires an approved deliverable recovery-address model; the current production route creates a reset token but does not send it.

Direct login URL: `https://resend.com/login`

### Sentry And UptimeRobot

OAuth, CAPTCHA, or email verification may require direct interaction if no authenticated CLI/API session exists.

## Verified Deployment Checks

- GitHub CI passed for application commit `d3a791c` on 2026-07-19.
- Vercel deployed that commit and the `notsipbook.vercel.app` alias is ready.
- The Vercel authentication proxy returns `401 Invalid credentials` for an invalid login rather than rejecting the canonical origin.
- A disposable registration, login, session, refresh, logout, and cleanup lifecycle passed against production.
- Neon reported 14 migrations and no pending migrations.
- The temporary object-storage bucket and production media table contain no objects, so no media copy is required during the R2 cutover.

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
