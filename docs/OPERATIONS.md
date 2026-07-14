# NotsipBook Operations Runbook

This runbook covers production-style operation that can be automated from the repository.

## Preflight

Before deploying a production environment:

```bash
corepack pnpm install --frozen-lockfile
corepack pnpm db:generate
corepack pnpm test:unit
corepack pnpm validate
corepack pnpm audit --prod
corepack pnpm build
corepack pnpm ops:check:production-env -- --file .env.production
```

The production env checker fails on unsafe defaults and prints warnings for deployment choices that may be acceptable for a small pilot but should be reviewed.

## Deployment Order

1. Provision PostgreSQL and Redis.
2. Provision S3-compatible object storage and create the media bucket.
3. Configure production environment variables from `.env.production.example`.
4. Run database migrations:

```bash
corepack pnpm db:deploy
```

5. Start services in this order. In Docker Compose, core dependencies have healthchecks and dependent services wait for those healthchecks before startup:
   - wallet service
   - API service
   - worker service
   - app service
   - reverse proxy or edge route
6. Confirm health:
   - API: `/health`
   - wallet: `/health`
   - app: `/`
   - media proxy: authenticated `/storage/*` object request
   - runtime report: `corepack pnpm ops:health-report -- --file .env.production`
7. Run QA smoke checks against the deployed URL:

```bash
corepack pnpm qa:smoke
```

## Backups

PostgreSQL backups use `pg_dump` custom format:

```powershell
corepack pnpm ops:backup:postgres -- -DatabaseUrl "postgresql://USER:PASSWORD@HOST:5432/notsipbook"
```

Restore requires explicit confirmation:

```powershell
corepack pnpm ops:restore:postgres -- -BackupFile "backups/postgres/notsipbook-postgres-YYYYMMDD-HHMMSS.dump" -DatabaseUrl "postgresql://USER:PASSWORD@HOST:5432/notsipbook" -ConfirmRestore RESTORE
```

For local filesystem media storage only:

```powershell
corepack pnpm ops:backup:local-media
```

For S3-compatible production storage, enable provider-side bucket versioning or scheduled bucket replication where available. If the provider has no managed backup, schedule `mc mirror` or equivalent object-storage sync to a second bucket.

## Monitoring

Minimum production monitoring:

- uptime checks for app, API `/health`, wallet `/health`, and media proxy
- PostgreSQL CPU, memory, connections, storage, and backup success alerts
- Redis memory, connection, and queue-lag alerts
- worker queue lag for media, notifications, feed rollups, and wallet outbox
- error tracking for browser app and API services
- log retention for auth, verification review, moderation, wallet transfer, media upload, and worker failures
- support procedures should capture the `X-Request-Id` response header or `requestId` error payload when investigating failures

For a deployed environment with secrets configured, generate an operator-readable health and backlog report:

```bash
corepack pnpm ops:health-report -- --file .env.production
```

Set `OPS_API_HEALTH_URL` or `OPS_WALLET_HEALTH_URL` if the public health URLs differ from `APP_URL` and `WALLET_SERVICE_URL`.

Recommended free-tier path for pilot:

- GitHub Actions for CI
- provider-native PostgreSQL and Redis metrics where hosted
- Sentry free tier for app/API error tracking
- UptimeRobot or Better Stack free tier for HTTP uptime checks
- Cloudflare free DNS/proxy if using a public domain

## Incident Checks

If messages, notifications, or wallet receipts stop appearing:

1. Check API `/health` and wallet `/health`.
2. Check Redis availability.
3. Check worker logs.
4. Inspect `app_outbox_events` rows where `status` is `PENDING`, `PROCESSING`, or `FAILED`.
5. Restart the worker after Redis/database connectivity is restored.

If media fails:

1. Confirm object storage credentials and bucket access.
2. Confirm Caddy or the edge proxy calls `/v1/media/authz` before serving `/storage/*`.
3. Check `media_objects.processing_status` for `FAILED`.
4. Confirm FFmpeg is available for video processing when video optimization is expected.

## Security Review Checklist

- Replace all placeholder secrets.
- Keep `.env`, `.env.*`, and provider secrets out of Git.
- Use HTTPS-only origins in production.
- Keep wallet service private to the internal network.
- Keep object storage private behind the authenticated media proxy.
- Run API, app, wallet, and worker containers as non-root users.
- Confirm password-reset delivery is backed by deliverable mailboxes or an approved recovery-contact workflow before onboarding pilot users.
- Run `corepack pnpm audit --prod` before every release.
- Run restore tests on a non-production database at least monthly.
