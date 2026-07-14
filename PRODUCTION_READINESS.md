# NotsipBook Production Readiness

This document tracks the current pilot-deployment posture for NotsipBook. It is intentionally practical: items here should be proven by code, configuration, test output, an operations runbook, or an external production service decision.

## Current Hardening Status

- Authentication sessions use server-side refresh-session checks for cross-app verification, not only JWT signature validation.
- Refresh-token rotation and password-reset confirmation use conditional updates to prevent concurrent token reuse.
- Cookie-mode auth responses avoid returning bearer tokens in JSON payloads.
- Password-reset request responses use one generic success message to avoid account enumeration.
- User-created chat messages cannot spoof server-owned `SYSTEM`, wallet-transfer, call-timeline, or delivery metadata.
- Chat media messages must reference media uploaded by the sending user for the `CHAT` purpose.
- Call metadata strips server-owned timeline fields.
- Cookie-authenticated unsafe requests require a trusted same-origin `Origin` or `Referer`; bearer-token API clients are not subject to the cookie CSRF guard.
- Internal wallet-service bearer tokens are compared by fixed-length digest with constant-time comparison.
- Auth, password reset, verification submission/review, media uploads, wallet PIN/unlock/transfer, and moderation write endpoints have endpoint-specific rate limits on top of the global limiter.
- Stored media delivery now verifies object-level authorization: verification documents are limited to the applicant plus moderators/admins, chat media requires visible chat membership, and social media follows content visibility and block rules.
- SVG uploads are rejected even where images are accepted, reducing stored-media XSS risk.
- Feed, saved-post, update, activity, search, and popular-user queries filter blocked author relationships consistently.
- Wallet chat transfers use an atomic conditional debit and ledger entries are written from committed balances to prevent concurrent overspend races.
- API and wallet health endpoints check PostgreSQL connectivity and return `503` when the database is degraded.
- API and wallet responses include `X-Request-Id`, and error payloads include the same request ID for support/log correlation.
- Docker runtime images run as the unprivileged `node` user, and Compose waits for healthy core dependencies before starting dependent services.
- Websocket event handlers validate malformed client payloads and fail closed for chat presence and call signaling events.
- GitHub Actions CI is defined for install, Prisma generation, unit tests, validation, dependency audit, and production build.
- Production environment validation is automated with `corepack pnpm ops:check:production-env -- --file .env.production`.
- Runtime health/backlog reporting is automated with `corepack pnpm ops:health-report -- --file .env.production`.
- PostgreSQL backup/restore and local-media backup scripts are available under `scripts/ops`.
- Operations and external service setup runbooks are documented in `docs/OPERATIONS.md` and `docs/EXTERNAL_SERVICES.md`.
- Manual pilot account, provider, legal, and tool actions are tracked in `docs/PILOT_MANUAL_ACTIONS.md`.
- Verification workflow now has first-class database models, API routes, profile UI, moderator/admin review UI, and visible credential status badges.
- Verification submission/review, wallet transfers, and moderation block/report actions write structured audit logs without storing document contents, license numbers, reviewer notes, PINs, report details, or reset/payment secrets in the audit payload.
- Refresh-session and password-reset token hashes have lookup indexes for production-scale auth paths.
- Verification document uploads accept images, PDFs, and plain text, with executable-like files rejected by client-side upload policy.
- Production dependency audit is currently clean after patching Next.js and transitive dependency advisories.
- `.env` and `.env.*` are ignored by git and Docker build context while `.env.example` and `.env.production.example` remain tracked.
- Generated Caddy runtime data is ignored, and stale generated Caddy private-key material has been removed from the workspace.
- Unit tests cover metadata sanitizers, CSRF guard behavior, media authorization, media upload-policy behavior, audit-log helpers, and constant-time token comparison.

## Required Validation Gates

Run these before every pilot build:

```bash
corepack pnpm db:generate
corepack pnpm test:unit
corepack pnpm validate
corepack pnpm build
```

For a database-backed deployment, also run:

```bash
corepack pnpm db:deploy
corepack pnpm qa:smoke
```

## Pilot Blockers Requiring External Decisions

- Health authority verification sources: choose whether reviewers manually verify credentials or integrate official licensing registries per country.
- Production identity policy: define which applicant types can join before approval and what unverified accounts can access.
- Account recovery: decide whether `@notsip.book` identities are deliverable mailboxes or approve a separate recovery-contact model before relying on production password reset.
- Payments and wallet compliance: select payment rails, KYC/AML requirements, dispute flow, ledger export, and financial reporting owner.
- Media storage: choose production S3-compatible storage, retention rules, malware scanning, and backup/recovery policy.
- Calls: provide production TURN infrastructure and decide whether clinical calls require recording restrictions or additional audit logs.
- Observability: choose logging, error reporting, metrics, uptime checks, alert routing, and retention.
- Backups and disaster recovery: define PostgreSQL backup cadence, restore testing, RPO/RTO, and media-object recovery.
- Legal and privacy review: approve terms, privacy policy, medical-disclaimer language, data-processing agreements, and country-specific data residency.
- Load testing: run realistic concurrent chat, feed, media, and wallet workloads before expanding beyond a small pilot.
- Production infrastructure: replace development Docker Compose defaults for database, Redis, MinIO, and exposed ports before internet-facing deployment.

## Approval Or Infrastructure-Gated Backlog

These are not blockers to the repository-side pilot baseline above, but they should be scheduled after the required external decisions and infrastructure are available.

1. Add database-backed API integration tests for verification application submission and moderator review after an isolated test PostgreSQL runtime is available in CI.
2. Add integration tests for media authorization through the Caddy `/storage/*` forward-auth path after Docker or an equivalent reverse-proxy test runtime is available.
3. Add OpenAPI examples and a detailed reviewer operations runbook after the final verification policy is approved.
4. Expand verified-status badges into search, notifications, post/reel author rows, and chat member surfaces after product approval for where verification status should be visible.
5. Add provider-specific deployment probes for worker, Redis queue lag, object storage, and media processing latency after hosting providers are selected.
6. Expand audit/event logs into privileged admin actions and call lifecycle updates after retention and clinical-call audit policy are approved.
7. Add automated load tests for chat, feed, uploads, and wallet transfers after pilot concurrency targets and a disposable hosted test environment are approved.
