# NotsipBook Pilot Manual Actions

This checklist contains the remaining production-readiness work that cannot be safely completed only from this repository because it requires external accounts, verification codes, provider-side settings, installed tools, legal/product approval, or live infrastructure.

Do not paste passwords, OTPs, API tokens, private keys, or recovery codes into source files, issue comments, CI logs, shell history, or chat transcripts. Put production secrets only in provider secret stores or an untracked `.env.production` file.

## Tooling Needed On This Machine

- Install Git or add it to `PATH` if you want local diff/status/commit automation from this workspace.
- Install Docker Desktop or Docker Engine if you want to run `docker compose config`, `corepack pnpm qa:https:start`, and containerized pilot smoke tests from this machine.
- Install PostgreSQL client tools if you want `scripts/ops/backup-postgres.ps1` and `scripts/ops/restore-postgres.ps1` to run locally with `pg_dump` and `pg_restore`.

## Required External Services

1. GitHub repository and CI
   - Push the repository.
   - Enable GitHub Actions.
   - Require a green CI check before merging to the pilot branch.

2. PostgreSQL
   - Create a production or pilot database on a free-tier-capable provider.
   - Put the connection string in deployment secrets as `DATABASE_URL`.
   - Run `corepack pnpm db:deploy`.
   - Configure provider backups or schedule `corepack pnpm ops:backup:postgres`.

3. Redis
   - Create a Redis instance for queues, cache, rate limiting, and socket fan-out.
   - Set `REDIS_URL` and `SOCKET_REDIS_ENABLED=true`.
   - Confirm API and wallet health report Redis as `ready`.

4. S3-compatible object storage
   - Create a private bucket for media and verification documents.
   - Create least-privilege access keys.
   - Set `MEDIA_BACKEND=s3` and all `S3_*` variables.
   - Keep object access private behind the media authorization proxy.

5. TURN for calls
   - Create TURN credentials or a shared secret.
   - Set `WEBRTC_TURN_URLS` and either `WEBRTC_TURN_SECRET` or static TURN credentials.
   - Test calls between two different networks before pilot use.

6. DNS and HTTPS
   - Choose the pilot hostname.
   - Configure DNS and TLS.
   - Keep browser origins aligned with `APP_URL`, `AUTH_URL`, `API_URL`, and `APP_ORIGINS`.

7. Uptime and error monitoring
   - Add uptime checks for the app URL, API `/health`, wallet `/health`, and media proxy.
   - Configure an error tracker such as Sentry only after approving provider and PII-scrubbing settings.

## Product And Compliance Decisions

- Verification policy: decide whether moderators verify manually or use official licensing registry integrations per country.
- Admission policy: define what unverified clinicians, students, institutions, and staff can access before approval.
- Account recovery: decide whether `@notsip.book` identities are deliverable mailboxes or approve a separate verified recovery contact model.
- Wallet compliance: define KYC/AML scope, payment rails, dispute handling, financial reporting, and ledger export ownership before real-money payments.
- Clinical communications: decide whether calls, referrals, or second opinions require retention rules, recording restrictions, or additional clinical audit logs.
- Legal/privacy: approve terms, privacy policy, medical disclaimer, data residency, and data-processing agreements for each pilot region.
- Load testing target: approve pilot concurrency targets before broader load tests are run against hosted infrastructure.

## Vercel Frontend Deployment (current blocker — 2026-07-18)

The backend (API / wallet / worker) is **already live on Render free tier**. Only the **frontend moves to Vercel**. The Vercel deploy is currently **blocked** by a stale remote `services` config on the `notsipbook` project (the CLI detects `notsipbook-api` / `notsipbook-wallet` / `notsipbook-app` services and refuses single-frontend build settings).

Full detail, project IDs, env vars, and the 3 resolution options (recreate project / find+delete hidden services / dashboard convert) are in [`PRODUCTION_READINESS.md`](PRODUCTION_READINESS.md:107) under "Migration: Frontend → Vercel, Backend stays on Render".

Quick facts for whoever resolves it:

- Vercel project `notsipbook`, ID `prj_9eRrAW4yDhCbSJZgl3Scq3ppLuO3`, team `team_B9o1mhATZWiKVuG2Ca6Zp4ER`, GitHub `Notsip-995/NotsipBook` (branch `main`).
- `vercel.json` is clean; `.vercelignore` excludes backend/runtime dirs.
- 3 Vercel env vars set: `NEXT_PUBLIC_API_URL=/api/v1`, `NEXT_PUBLIC_SOCKET_TRANSPORTS=websocket,polling`, `API_PROXY_ORIGIN=https://notsipbook-api.onrender.com`.
- Shell is **cmd.exe**; Vercel token at `C:\Users\UGHE Student\AppData\Roaming\xdg.data\com.vercel.cli\auth.json`.
- Fastest fix: delete + recreate the Vercel project, re-link GitHub, re-add the 3 env vars, then `vercel link --yes && vercel build && vercel deploy --prebuilt --prod --yes`.

## Final Pilot Commands

After secrets and services are configured:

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
