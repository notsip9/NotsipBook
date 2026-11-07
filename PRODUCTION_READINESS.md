# NotsipBook Production Readiness

> **Historical document — last updated 2026-07-19.** It records the pre-Railway migration handoff and is retained for context. Do not use it as the current release status. Current production evidence is in [Production QA Status — 2026-11-07](docs/operations/QA_STATUS_2026-11-07.md) and [Operations Master Status](docs/OPERATIONS_MASTER_STATUS.md). The current source of truth is `notsip9/NotsipBook`; the older `Notsip-995/NotsipBook` references below are historical.

Last updated: 2026-07-19.

This file is the deployment handoff for the Rwanda investor-ready pilot. Repository hardening is complete; continue from the external deployment checkpoint below rather than restarting discovery.

## Product Constraints

- NotsipBook is verification-gated infrastructure for the medical community.
- The Rwanda pilot uses founder-managed RDMC and institutional ID review.
- The founder is the first wallet agent and manually handles pilot deposits and withdrawals.
- These manual workflows are intentional pilot-stage product decisions.
- The application remains offline-first.
- Production source must remain in the private GitHub repository.

## Repository Baseline

- Private GitHub repository: `Notsip-995/NotsipBook`.
- Production branch: `main`.
- Baseline commit before the Railway migration: `6d9a798092cb84842d02d66c850a5c8eb619829a`.
- Current application code commit: `d3a791ca5a30fddc2ace3ac71fdfc3ee09563671`.
- The redesigned authentication UI is live on `https://notsipbook.vercel.app`.
- The replacement service worker, manifest, and icon resources return successfully from Vercel.
- GitHub CI passed for the current application code commit.
- Unit tests, source validation, Prisma validation, dependency audit, and production build passed.
- GitHub Actions runs repository validation only. Provider-native Git integrations deploy Vercel and Railway.

## Approved Production Architecture

| Provider | Purpose | Status |
| --- | --- | --- |
| GitHub | Private source control and CI | Fully configured |
| Vercel | Next.js frontend | Fully configured |
| Railway | API, wallet, and worker services | Partially configured |
| Neon | PostgreSQL | Fully configured |
| Upstash | Redis | Fully configured |
| Cloudflare R2 | Private object storage | Not configured |
| Cloudflare | DNS and HTTPS | Not configured |
| Resend | Transactional email | Not configured |
| Metered | TURN relay | Partially configured |
| Sentry | Error monitoring | Partially configured |
| UptimeRobot | Uptime checks | Not configured |

Render is a temporary workaround only. It is not part of the production contract and must not receive new production configuration. Backblaze B2 remains operational only until the Cloudflare R2 bucket is verified and any required objects are migrated.

## Verified External State

- Vercel project ID: `prj_fzh2A7ryiLpZEBShMoUXfV7eOWZq`.
- Vercel team ID: `team_B9o1mhATZWiKVuG2Ca6Zp4ER`.
- Vercel production alias: `https://notsipbook.vercel.app`.
- Railway account is authenticated.
- Railway project `faithful-generosity` is linked locally and connected to `Notsip-995/NotsipBook`.
- Railway production environment ID: `ddba9b38-ab1b-46a4-ba98-56d982ee9180`.
- Railway API service currently has the reserved domain `https://notsipbook-production.up.railway.app`.
- Railway refused wallet/worker creation on 2026-07-19 because the account trial expired. Plan selection and any payment approval require direct founder action.
- Railway accepted the API service role and production variables with deployments suppressed. Legacy variables were removed, but reconnecting the Git source from its historical `master` configuration to `main` is blocked by the same expired-plan gate.
- Neon contains 14 applied Prisma migrations. `prisma migrate deploy` confirmed there were no pending migrations on 2026-07-19.
- Upstash responds to Redis `PING`.
- The ignored `.env.production` contains the current Neon, Upstash, shared-secret, and temporary Backblaze values.
- The temporary Backblaze bucket and production `media_objects` table were empty on 2026-07-19, so the R2 cutover requires no object copy.
- The production environment contract passes with a warning that TURN is not configured.
- The health report currently passes against the temporary Render API and wallet; it must be rerun after the Railway cutover.
- Cloudflare Wrangler and Sentry CLI are installed but unauthenticated.
- Browser automation reaches the provider login pages, but Cloudflare stops at its security-verification challenge and Resend, Sentry, UptimeRobot, and Metered require direct sign-in or OAuth approval.
- Vercel has no custom domains configured. `notsip.book` returned NXDOMAIN on 2026-07-19, so Cloudflare DNS/HTTPS and sending-domain verification require control of a registered pilot domain.
- Sentry SDK `10.66.0` is integrated for the Next.js client/server/edge runtimes and the Railway API, wallet, and worker roles. It removes default PII and remains disabled until provider DSNs are configured.
- Non-secret Sentry environment and zero-tracing defaults are staged in Vercel and the Railway API service.

## Deployment Audit Findings

- Repository and `origin/main` matched at baseline.
- The old authentication copy is absent from the baseline commit.
- Current Vercel and temporary Render frontends serve the redesigned authentication interface.
- A missing replacement `public/sw.js` allowed older browsers to remain controlled by a stale service worker. Commit `6d9a798` fixed this.
- Render API rejected `Origin: https://notsipbook.vercel.app` because its live `APP_ORIGINS` did not match repository expectations.
- The canonical Vercel origin is also enforced as a first-party hosted origin in code so temporary-provider environment drift cannot disable production authentication.
- Render cold starts exceeded the browser authentication timeout, making login unreliable even when cookies were otherwise correct.
- Session cookies are host-only, `Secure`, `HttpOnly`, and `SameSite=Lax`, which is correct for the same-origin Vercel proxy design.
- Static icon, manifest, and service-worker resources are present in the current Vercel deployment.
- On 2026-07-19, the canonical Vercel endpoint passed a disposable production lifecycle covering registration, login, authenticated session bootstrap, refresh rotation, logout, and post-logout anonymity. The test account was deleted after the check.

## Railway Deployment Contract

The repository uses:

- `Dockerfile.railway`
- `railway.json`
- `scripts/ops/start-railway-service.mjs`

Each Railway service builds the same backend image and sets one role:

- API: `SERVICE_ROLE=api`
- Wallet: `SERVICE_ROLE=wallet`
- Worker: `SERVICE_ROLE=worker`

API and wallet entrypoints honor Railway's injected `PORT`. The wallet should use Railway private networking and remain protected by `INTERNAL_SERVICE_TOKEN`.

## Required Validation Gates

Run before publishing a deployment commit:

```bash
corepack pnpm db:generate
corepack pnpm test:unit
corepack pnpm validate
corepack pnpm audit --prod
corepack pnpm build
```

After provider secrets and final URLs are configured:

```bash
corepack pnpm ops:check:production-env -- --file .env.production
corepack pnpm db:deploy
corepack pnpm ops:health-report -- --file .env.production
corepack pnpm qa:smoke
```

## Remaining External Work

1. Create the Railway wallet and worker services beside the linked API service.
2. Reconnect all Railway Git sources to `main` and configure the wallet/worker variables without printing or committing secret values.
3. Deploy all three Railway services and generate the API domain.
4. Update Vercel `API_PROXY_ORIGIN` and Railway `APP_ORIGINS`.
5. After the Railway cutover, repeat registration, login, session refresh, logout, sockets, media, and the founder-managed wallet workflow against Railway.
6. Create and verify a private Cloudflare R2 bucket before retiring Backblaze B2.
7. Configure Resend after the password-recovery address model and sending domain are ready.
8. Configure Cloudflare DNS/HTTPS when the pilot domain is available in the authenticated Cloudflare account.
9. Complete Metered login/security verification and create TURN credentials.
10. Create Sentry projects, add DSNs and source-map credentials to provider secret stores, and verify event delivery.
11. Create UptimeRobot monitors for the frontend and public health endpoints.

## Human-Gated Decisions

- Password recovery needs a deliverable recovery address model. The internal `@notsip.book` identity alone is not necessarily a mailbox, and the current production route creates reset tokens without sending them.
- Railway requires the founder to select and approve a plan before service creation or deployment can continue.
- DNS configuration requires control of the chosen domain.
- Metered may require interactive security verification.
- Legal/privacy, KYC/AML, clinical retention, and country-specific data handling require founder and professional review before scaling beyond the pilot.
- Real-money wallet activity remains founder-managed during the Rwanda pilot.
