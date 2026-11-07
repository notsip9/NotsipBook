# External Service Setup

> **Status note — 2026-11-07.** The provider statuses below were last reviewed in July 2026 and are historical. Current production evidence is in [Production QA Status — 2026-11-07](operations/QA_STATUS_2026-11-07.md). The current source repository is `notsip9/NotsipBook`; the Railway project is `NotsipBook` (`c84f8ea9-7c2f-4ea4-9ce5-ef8fdac264ad`). The production wallet currently returns 503 (#36).

Use the providers in this file for the production pilot. Free tiers or free allowances are preferred, but provider policy and usage limits must be checked in the provider account.

## Provider Status

| Provider | Purpose | Status |
| --- | --- | --- |
| GitHub | Private source and CI | Fully configured |
| Vercel | Frontend | Fully configured |
| Railway | API, wallet, workers | Partially configured |
| Neon | PostgreSQL | Fully configured |
| Upstash | Redis | Fully configured |
| Cloudflare R2 | Object storage | Not configured |
| Cloudflare | DNS and HTTPS | Not configured |
| Resend | Transactional email | Not configured |
| Metered | TURN | Partially configured |
| Sentry | Error monitoring | Partially configured |
| UptimeRobot | Uptime monitoring | Not configured |

Render is classified as `Temporary workaround` and is not a production provider. Backblaze B2 is also a temporary storage workaround until R2 is verified.

## Railway

- Project: linked existing project `faithful-generosity`.
- Environment: `production`.
- Source: private GitHub repository `Notsip-995/NotsipBook`, branch `main`.
- Services: API, wallet, worker.
- Required role values: `api`, `wallet`, and `worker`.
- Keep the wallet private and set `WALLET_SERVICE_URL` through Railway private networking.
- The API role and shared production variables are staged with deploys suppressed. Reconnect the Git source to branch `main` after Railway plan approval.

## Neon

- Keep the current Neon database.
- Do not create a replacement database.
- Run `corepack pnpm db:deploy` after validating the final production environment.
- Configure backup and restore testing appropriate to the pilot.

## Upstash

- Keep the current Redis instance.
- Set `SOCKET_REDIS_ENABLED=true`.
- Monitor command limits and worker queue backlog.

## Cloudflare R2

1. Create a private bucket named for production media.
2. Create least-privilege S3-compatible credentials.
3. Set `MEDIA_BACKEND=s3`, `S3_ENDPOINT`, `S3_REGION=auto`, `S3_ACCESS_KEY`, `S3_SECRET_KEY`, and `S3_BUCKET`.
4. Keep `S3_PUBLIC_URL` on the authenticated `/storage/<bucket>` application route.
5. Verify write, read, delete, and authorization behavior.
6. Replace the temporary Backblaze credentials. No object copy is required because both the temporary bucket and production media table were empty on 2026-07-19.

## Vercel

- Project: `notsipbook`.
- Production branch: `main`.
- Browser API path: `/api/v1`.
- Socket path uses the frontend origin.
- `API_PROXY_ORIGIN` must reference the Railway API origin.

## Cloudflare DNS And HTTPS

1. Confirm control of the chosen pilot domain.
2. Add the domain to Cloudflare.
3. Point the frontend hostname to Vercel.
4. Add any approved API hostname to Railway.
5. Use Full (strict) TLS.
6. Keep application origins and cookie policy aligned with the final hostnames.

## Resend

Configure only after deciding where password-reset messages can be delivered. The current production route creates a reset token but intentionally does not expose or send it in production. Implement the approved recovery-address model and Resend delivery, verify a sending domain, create a restricted API key, and store it only in provider secret stores.

## Metered

Complete interactive login/security verification if requested. Create TURN credentials, configure the `WEBRTC_TURN_*` variables, and test calls across two different networks.

## Sentry

The Next.js and Node SDK hooks are integrated and disabled until DSNs are supplied. After interactive account authentication, create the frontend and backend projects on the free tier, keep provider-side PII scrubbing enabled, store DSNs/auth tokens only in provider settings, and verify one sanitized frontend and backend event.

## UptimeRobot

Create checks for the Vercel frontend and Railway API health. Monitor the wallet only through an approved protected or internal health strategy.

## Secret Handling

Never commit or print:

- passwords
- OTPs
- recovery codes
- API tokens
- private keys
- `.env` or `.env.production`
