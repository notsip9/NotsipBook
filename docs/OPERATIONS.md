# NotsipBook Operations Runbook

## Preflight

```bash
corepack pnpm install --frozen-lockfile
corepack pnpm db:generate
corepack pnpm test:unit
corepack pnpm validate
corepack pnpm audit --prod
corepack pnpm build
corepack pnpm ops:check:production-env -- --file .env.production
```

Keep `.env.production` and provider secrets out of Git, logs, documentation, and command output.

## Production Topology

- Vercel: Next.js frontend.
- Railway: API, private wallet service, and worker.
- Neon: PostgreSQL.
- Upstash: Redis, queues, rate limiting, and socket fan-out.
- Cloudflare R2: private media storage.
- Cloudflare: DNS and HTTPS.
- Resend: transactional email after recovery-address approval.
- Metered: TURN.
- Sentry: browser and server error monitoring.
- UptimeRobot: HTTP uptime checks.

Render may remain available only as a temporary comparison environment during migration. Do not add new production dependencies to it.

## Deployment Order

1. Confirm Neon and Upstash connectivity.
2. Provision and test the private Cloudflare R2 bucket.
3. Configure Railway API, wallet, and worker variables.
4. Run `corepack pnpm db:deploy`.
5. Deploy Railway wallet, API, then worker.
6. Set Vercel `API_PROXY_ORIGIN` to the Railway API origin.
7. Set Railway `APP_ORIGINS` to the Vercel production origin and approved custom origin.
8. Deploy Vercel from `main`.
9. Configure Cloudflare DNS and TLS.
10. Configure Resend, Metered, Sentry, and UptimeRobot.
11. Run the production health report and QA smoke suite.

## Health Checks

- Frontend: `/`
- API: `/health`
- Wallet: `/health` over Railway private networking or an explicitly approved protected probe
- Media capabilities: `/api/v1/media/capabilities` through the Vercel proxy
- Runtime report: `corepack pnpm ops:health-report -- --file .env.production`

Capture `X-Request-Id` or the `requestId` response field when investigating API failures.

## Backups

PostgreSQL backup:

```powershell
corepack pnpm ops:backup:postgres -- -DatabaseUrl "postgresql://USER:PASSWORD@HOST:5432/notsipbook"
```

Restore requires explicit confirmation:

```powershell
corepack pnpm ops:restore:postgres -- -BackupFile "backups/postgres/notsipbook-postgres-YYYYMMDD-HHMMSS.dump" -DatabaseUrl "postgresql://USER:PASSWORD@HOST:5432/notsipbook" -ConfirmRestore RESTORE
```

Keep the R2 bucket private. Enable provider-side versioning or schedule replication when available, and test restoration before broad pilot onboarding.

## Incident Checks

If authentication fails:

1. Confirm the frontend proxy points to Railway.
2. Confirm Railway `APP_ORIGINS` includes the exact browser origin.
3. Check API health, Neon, and Upstash.
4. Inspect cookie attributes and `X-Request-Id`.
5. Clear only obsolete service-worker/cache state if the browser serves an old build.

If messages, notifications, or wallet receipts stop:

1. Check API health and Railway service status.
2. Check Upstash connectivity.
3. Check worker logs.
4. Inspect pending or failed outbox events.
5. Restart the worker only after the dependency failure is corrected.

If media fails:

1. Confirm R2 credentials and private bucket access.
2. Confirm `/storage/*` routes through the API authorization path.
3. Check `media_objects.processing_status`.
4. Confirm FFmpeg is available in the worker image.

## Security

- Keep the GitHub repository private.
- Keep the wallet on private networking.
- Keep R2 objects private behind application authorization.
- Use HTTPS-only production origins.
- Rotate exposed account passwords immediately.
- Never store passwords, OTPs, tokens, recovery codes, or keys in the repository.
- Preserve founder-managed verification and wallet-agent controls for the Rwanda pilot.
