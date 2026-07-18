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
- Stored media can be delivered on Render without Caddy through the API `/storage/<bucket>/<object>` route, with the same object-level authorization and media access-token checks.
- The Next app proxy allows `/storage/*` through to the API rewrite, and production builds default `API_PROXY_ORIGIN` to `https://notsipbook-api.onrender.com` if Render app env is missing that variable.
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

## Deployment Continuation Checkpoint

Last updated: 2026-07-18.

Use this section as the handoff point if deployment continues from another Codex profile. Do not restart repository analysis or production-readiness auditing unless a deployment failure requires a code change. The repository baseline has already been reviewed, hardened, validated, pushed to the private GitHub repository, and accepted for deployment work.

Current source control context:

- Private GitHub repository: `Notsip-995/NotsipBook`.
- Default branch: `main`.
- GitHub CLI auth was active locally as `Notsip-995`.
- Working tree note: `.github/workflows/ci.yml` had an existing deployment-related local modification adding Docker publish and placeholder deploy jobs. Treat it as pre-existing context; do not overwrite or commit it without reviewing whether it is intended.
- A Render Blueprint has been added at `render.yaml` for the pilot services. It intentionally uses `sync: false` for provider credentials and shared secrets so secret values are entered in Render, not committed.

External infrastructure completed or verified:

- Backblaze B2 object storage is operational.
  - Bucket: `notsipbook-production-media`.
  - Endpoint: `https://s3.us-east-005.backblazeb2.com`.
  - Local verification passed for private bucket head, object write, object read, and object delete.
  - The current key is stored only in the ignored local production environment file / protected runtime artifacts; do not print it.
- Neon PostgreSQL is operational.
  - Database: `notsipbook`.
  - Role recorded in local runtime artifact: `notsipbook_owner`.
  - Prisma reported 14 migrations and `Database schema is up to date!`.
  - Use the recovered production database URL from `.env.production` or `.runtime/secrets/neon-database-url.xml`; do not paste or log it.
- Upstash Redis is operational.
  - Redis ping returned `PONG`.
  - Use the recovered Redis URL from `.env.production` or `.runtime/secrets/upstash-redis-url.xml`; do not paste or log it.
- `.env.production` is ignored and currently contains recovered Neon, Upstash, and Backblaze settings plus fresh non-placeholder `JWT_SECRET` and `INTERNAL_SERVICE_TOKEN`.
- Local `.env.production` public URL fields were aligned to the planned Render service names:
  - `APP_URL=https://notsipbook-app.onrender.com`
  - `AUTH_URL=https://notsipbook-app.onrender.com`
  - `API_URL=https://notsipbook-api.onrender.com`
  - `API_PROXY_ORIGIN=https://notsipbook-api.onrender.com`
  - `NEXT_PUBLIC_API_URL=/api/v1`
  - `APP_ORIGINS=https://notsipbook-app.onrender.com`
  - `OPS_API_HEALTH_URL=https://notsipbook-api.onrender.com/health`
  - `OPS_WALLET_HEALTH_URL=https://notsipbook-wallet.onrender.com/health`
- `corepack pnpm exec node scripts/ops/check-production-env.mjs --file .env.production` passed after the provider values were recovered.
  - Expected warnings at that point: TURN is empty, and `COOKIE_DOMAIN` is empty for single-origin deployment.
- 2026-07-18 validation after Render Blueprint/media-delivery continuation:
  - `corepack pnpm validate` passed.
  - `corepack pnpm test:unit` passed: 18 tests.
  - `corepack pnpm build` passed.
  - `corepack pnpm exec node scripts/ops/check-production-env.mjs --file .env.production` passed with the expected TURN and `COOKIE_DOMAIN` warnings.

Important unresolved environment details before public hosting is considered ready:

- `APP_URL`, `AUTH_URL`, `API_URL`, `NEXT_PUBLIC_API_URL`, and `APP_ORIGINS` still need to be aligned with the final hosting URLs. The env checker may accept placeholder HTTPS domains syntactically, so verify these manually.
- Preferred Render browser configuration is same-origin from the app by using Next rewrites:
  - `NEXT_PUBLIC_API_URL=/api/v1`
  - omit `NEXT_PUBLIC_SOCKET_URL` or leave it empty so Socket.IO uses the app origin;
  - `API_PROXY_ORIGIN=https://notsipbook-api.onrender.com`;
  - production app builds also default to `https://notsipbook-api.onrender.com` if `API_PROXY_ORIGIN` is missing, but the explicit env var remains preferred;
  - app rewrites proxy `/api/*`, `/socket.io/*`, and `/storage/*` to the API service.
- If the frontend and API are hosted on separate Render domains without the app proxy, set:
  - app/browser origin to the app URL, for example `https://notsipbook-app.onrender.com`;
  - API origin to the API URL, for example `https://notsipbook-api.onrender.com`;
  - `NEXT_PUBLIC_API_URL` for the app to `https://notsipbook-api.onrender.com/v1`;
  - `NEXT_PUBLIC_SOCKET_URL` for the app to `https://notsipbook-api.onrender.com`;
  - `APP_ORIGINS` on the API to include the app origin.
- `S3_PUBLIC_URL=/storage/notsipbook-production-media` is now compatible with Render because the app rewrites `/storage/*` to the API and the API serves `/storage/*` only after media authorization.

Provider/browser state at interruption:

- Metered TURN:
  - Signup reported `Account already exist, please login`.
  - Login page has no GitHub OAuth option.
  - Password-reset automation failed with `Security verification failed. Please try again.`
  - Human action required: open `https://dashboard.metered.ca/forget-password` or `https://dashboard.metered.ca/login`, complete Metered login/reset for `danpistondedieu@gmail.com`, then create TURN credentials.
  - Until completed, leave `WEBRTC_TURN_URLS`, `WEBRTC_TURN_USERNAME`, `WEBRTC_TURN_CREDENTIAL`, and `WEBRTC_TURN_SECRET` empty. Calls may fail across NATs without TURN.
- Render hosting:
  - Render login via GitHub OAuth succeeded.
  - Dashboard workspace: `My Workspace`.
  - Render can see the private repo `Notsip-995 / NotsipBook`.
  - The browser was on `https://dashboard.render.com/web/new` with the repo selected and the new web-service configuration form open.

Recommended Render continuation:

0. Preferred path: create a Render Blueprint from `render.yaml`.
   - In Render, create a new Blueprint from `Notsip-995/NotsipBook`.
   - Enter all values prompted by `sync: false` from the ignored local `.env.production`: `DATABASE_URL`, `REDIS_URL`, `S3_ACCESS_KEY`, `S3_SECRET_KEY`, `JWT_SECRET`, and `INTERNAL_SERVICE_TOKEN`.
   - The Blueprint defines `notsipbook-api`, `notsipbook-wallet`, `notsipbook-app`, and `notsipbook-worker`.
   - Cost note: Render free instances are used for the API, wallet, and app pilot web services. Render does not offer free background workers, so `notsipbook-worker` is set to `starter`; remove or defer that worker if no paid Render service should be created yet.

Manual fallback:

1. Create or finish the API web service first.
   - Service name: `notsipbook-api`.
   - Repository: `Notsip-995/NotsipBook`.
   - Runtime: Node.
   - Instance: free is acceptable only for a pilot smoke test; it is not production-grade.
   - Build command:

     ```bash
     corepack enable && corepack prepare pnpm@9.14.4 --activate && pnpm install --frozen-lockfile && pnpm db:generate && pnpm build:api
     ```

   - Start command:

     ```bash
     node dist-backend/backend/src/index.js
     ```

   - Required Render env overrides for API:

     ```bash
     NODE_ENV=production
     API_HOST=0.0.0.0
     API_PORT=10000
     APP_URL=https://notsipbook-app.onrender.com
     AUTH_URL=https://notsipbook-app.onrender.com
     API_URL=https://notsipbook-api.onrender.com
     API_PROXY_ORIGIN=https://notsipbook-api.onrender.com
     APP_ORIGINS=https://notsipbook-app.onrender.com
     COOKIE_SECURE=true
     MEDIA_BACKEND=s3
     S3_PUBLIC_URL=/storage/notsipbook-production-media
     SOCKET_REDIS_ENABLED=true
     WALLET_SERVICE_URL=https://notsipbook-wallet.onrender.com
     ```

   - Also import the secret/provider values from the ignored `.env.production`: `DATABASE_URL`, `REDIS_URL`, `S3_ENDPOINT`, `S3_REGION`, `S3_ACCESS_KEY`, `S3_SECRET_KEY`, `S3_BUCKET`, `S3_PUBLIC_URL`, `JWT_SECRET`, `INTERNAL_SERVICE_TOKEN`, queue/rate-limit values, and non-secret token TTL settings.

2. Create the wallet service.
   - Preferred architecture is a private service reachable only by the API. If Render free tier forces it to be public, keep it protected with `INTERNAL_SERVICE_TOKEN` and do not expose it as an end-user endpoint.
   - Service name if public web service is used: `notsipbook-wallet`.
   - Build command:

     ```bash
     corepack enable && corepack prepare pnpm@9.14.4 --activate && pnpm install --frozen-lockfile && pnpm db:generate && pnpm build:wallet
     ```

   - Start command:

     ```bash
     node dist-backend/wallet-service/src/index.js
     ```

   - Required env overrides:

     ```bash
     NODE_ENV=production
     WALLET_API_HOST=0.0.0.0
     WALLET_API_PORT=10000
     ```

   - Also import `DATABASE_URL`, `REDIS_URL`, `INTERNAL_SERVICE_TOKEN`, and shared production env needed by the wallet.

3. Create the frontend app service.
   - Service name: `notsipbook-app`.
   - Build command:

     ```bash
     corepack enable && corepack prepare pnpm@9.14.4 --activate && pnpm install --frozen-lockfile && pnpm db:generate && pnpm build:app
     ```

   - Start command:

     ```bash
     ./node_modules/.bin/next start --hostname 0.0.0.0 --port 10000
     ```

   - Required env overrides:

     ```bash
     NODE_ENV=production
     APP_URL=https://notsipbook-app.onrender.com
     AUTH_URL=https://notsipbook-app.onrender.com
     API_URL=https://notsipbook-api.onrender.com
     API_PROXY_ORIGIN=https://notsipbook-api.onrender.com
     NEXT_PUBLIC_API_URL=/api/v1
     NEXT_PUBLIC_SOCKET_URL=
     NEXT_PUBLIC_SOCKET_TRANSPORTS=websocket,polling
     COOKIE_SECURE=true
     ```

4. Create the worker service.
   - Service name: `notsipbook-worker`.
   - Build command:

     ```bash
     corepack enable && corepack prepare pnpm@9.14.4 --activate && pnpm install --frozen-lockfile && pnpm db:generate && pnpm build:worker
     ```

   - Start command:

     ```bash
     node dist-backend/workers/src/index.js
     ```

   - Import `DATABASE_URL`, `REDIS_URL`, S3 settings, queue settings, media-processing settings, and shared secrets from `.env.production`.

After Render services exist:

- Update `.env.production` locally with the actual Render URLs.
- Re-run:

  ```bash
  corepack pnpm exec node scripts/ops/check-production-env.mjs --file .env.production
  corepack pnpm db:deploy
  corepack pnpm ops:health-report -- --file .env.production
  ```

- Smoke-test:
  - API: `https://notsipbook-api.onrender.com/health`
  - Wallet: `https://notsipbook-wallet.onrender.com/health` or the private-service health URL if private.
  - App: `https://notsipbook-app.onrender.com`
  - Browser login/session flow.
  - Socket.IO connection.
  - One media upload/read path.
  - One wallet operation only in a disposable pilot/test account.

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
