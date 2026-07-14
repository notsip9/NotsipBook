# External Service Setup

The repository can be validated and built locally without external paid services. A production pilot still needs hosted infrastructure and account-side configuration.

Use free tiers where possible. Do not paste passwords, recovery codes, or OTPs into source files, issue comments, CI logs, or shell history.

## Required For Pilot

### GitHub

Purpose: source hosting and CI.

Automated in repo:

- `.github/workflows/ci.yml` runs install, Prisma generation, unit tests, validation, production audit, and production build.

Manual actions:

1. Push this repository to GitHub.
2. Confirm Actions are enabled for the repository.
3. Add protected branch rules after the first green CI run.

Cost: free for normal public/private repository pilot usage within GitHub free limits.

### PostgreSQL

Purpose: production database.

Free options:

- Railway free/trial credits where available
- Supabase free project
- Neon free project
- Render free PostgreSQL where available

Manual actions:

1. Create a database.
2. Copy the connection string into `DATABASE_URL`.
3. Run `corepack pnpm db:deploy`.
4. Configure provider backups if included; otherwise schedule `scripts/ops/backup-postgres.ps1`.

Cost: choose a free tier. Verify storage and sleeping limits before pilot users depend on it.

### Redis

Purpose: queues, cache, rate limiting, and socket fan-out.

Free options:

- Upstash Redis free tier
- Railway/Render Redis free or trial tier where available

Manual actions:

1. Create Redis.
2. Set `REDIS_URL`.
3. Set `SOCKET_REDIS_ENABLED=true`.
4. Confirm API `/health` reports Redis `ready`.

Cost: choose a free tier. Watch command/month limits.

### Object Storage

Purpose: media, verification documents, chat attachments, thumbnails, and generated video assets.

Free options:

- Cloudflare R2 free tier
- Backblaze B2 free allowance
- Supabase Storage free tier
- MinIO only for self-hosted/private LAN pilots

Manual actions:

1. Create a private bucket.
2. Create least-privilege access keys.
3. Set `MEDIA_BACKEND=s3` and all `S3_*` variables.
4. Ensure public object access is disabled unless the object path is still protected by the media authorization proxy.

Cost: choose a free tier; watch egress and storage limits.

### TURN

Purpose: reliable voice/video calls across NATs and mobile networks.

Free options:

- Metered.ca free tier
- Self-hosted coturn on a free VM only if available

Manual actions:

1. Create TURN credentials or a shared secret.
2. Set `WEBRTC_TURN_URLS`.
3. Set either `WEBRTC_TURN_SECRET` or `WEBRTC_TURN_USERNAME` and `WEBRTC_TURN_CREDENTIAL`.
4. Test calls from two different networks.

Cost: free tier possible; calls consume relay bandwidth.

### Account Recovery Email

Purpose: deliver password-reset links without exposing reset tokens in API responses.

Current limitation:

- NotsipBook currently treats `@notsip.book` as the platform identity. That address must be a deliverable mailbox, alias, or institutional routing address before production password reset can work through email.

Manual decision required:

1. Decide whether NotsipBook will operate mailboxes or aliases for `@notsip.book`.
2. If not, approve a product/data-model change for a separate verified recovery email or phone number.
3. After the account-recovery model is approved, configure a transactional email provider such as Resend, AWS SES, Mailgun, or provider-native email and add only provider keys to deployment secrets.

Cost: free tiers exist for low-volume transactional email, but domain registration, DNS, and sender verification may not be free.

## Recommended For Pilot

### Sentry

Purpose: browser/API error tracking.

Manual actions:

1. Create a free Sentry project for Next.js and Node.
2. Add DSNs as environment variables only after code integration is approved.
3. Keep PII scrubbing enabled.

Cost: free tier available.

### Uptime Monitoring

Purpose: HTTP health alerts.

Free options:

- UptimeRobot
- Better Stack free tier

Manual actions:

1. Add checks for the app URL, `/health`, and `/api/v1/media/capabilities`.
2. Configure email alerts.

Cost: free tier available.

### DNS / Edge

Purpose: public HTTPS domain, DNS, and optional edge protections.

Free option:

- Cloudflare free plan.

Manual actions:

1. Add domain to Cloudflare or your DNS provider.
2. Point app/API hostnames at the deployment.
3. Keep TLS full/strict.
4. Enable basic WAF/rate limiting if available on the free plan.

Cost: free for DNS/proxy on Cloudflare free plan; domain registration itself is not free.

## Manual Verification Gates

When account signup or service setup asks for a one-time email/SMS/WhatsApp code, CAPTCHA, or phone confirmation, pause automation and complete that step manually in the browser. After confirmation, continue by copying only non-secret configuration values into `.env.production` or provider secret settings.

Never commit:

- passwords
- OTPs
- recovery codes
- API tokens
- private keys
- `.env` or `.env.production`
