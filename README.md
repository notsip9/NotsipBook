# NotsipBook

Full-stack internal social platform for LAN deployment.

## Stack

- Next.js 16 frontend served from a single LAN host such as `https://notsip` or `https://notsip.local`
- Fastify + Socket.IO social API exposed behind the same host at `/api`
- Dedicated internal wallet service for NotsipBooks transfers and ledgering
- Background worker for media processing, queued notifications, wallet outbox recovery, and creator rollups
- PostgreSQL via Prisma
- Redis for queueing, cache, rate limiting, and multi-node socket fan-out
- S3-compatible object storage via MinIO
- Optional CoreDNS for internal `*.notsip.book` resolution
- Caddy for reverse proxying the UI, API, websockets, and media paths on one origin

## Internal Identity

- Only `@notsip.book` accounts are allowed.
- Username and email identity are tied together. `demo` becomes `demo@notsip.book`.
- The identity domain stays `@notsip.book` even when the app itself is opened through a LAN hostname like `https://notsip`.

## Local Start

1. Copy `.env.example` to `.env`.
2. Run `pnpm install`.
3. Run `pnpm db:generate`.
4. Apply the Prisma schema to PostgreSQL with `pnpm db:migrate` or `prisma db push`.
5. Seed demo data with `pnpm db:seed`.
6. Start the local Redis runtime with `pnpm redis:start`.
7. Confirm Redis is active with `pnpm redis:ping`.
8. Start the UI, social API, wallet service, and worker locally with `pnpm dev`.

`pnpm dev` is for code iteration only. Product validation should happen on the HTTPS QA runtime below so cookies, media permissions, installability, and sockets behave like deployment.

### Windows Redis Runtime

- On this machine, Redis is provided by a local Memurai runtime launched by the scripts in `scripts/native`.
- The runtime listens on `redis://127.0.0.1:6380`.
- Useful commands:
  - `pnpm redis:start`
  - `pnpm redis:status`
  - `pnpm redis:ping`
  - `pnpm redis:stop`
- API health exposes Redis readiness at `http://127.0.0.1:4000/health`.
- Wallet service health exposes Redis readiness at `http://127.0.0.1:4100/health`.

### Local Service URLs

- Web app: `http://127.0.0.1:3000`
- Social API: `http://127.0.0.1:4000`
- Wallet service: `http://127.0.0.1:4100`

## Native PWA Runtime

If you want the installable PWA flow without Docker:

1. Keep `DATABASE_URL` pointed at a working PostgreSQL instance.
2. Run `pnpm native:https:start`.
3. Trust the exported certificate at `infra/certs/notsip-local-root.crt` on the host and any client devices.
4. Open one of the printed HTTPS URLs and install the app from the browser or in-app banner.

Daily restart shortcuts:

- `pnpm redis:start`
- `pnpm native:https:start:fast`
- `pnpm native:https:status`
- `pnpm native:https:stop`

The native runtime uses local filesystem media storage, so MinIO is not required in this mode. Full instructions are in `docs/native-pwa.md`.

Demo credentials:

- `demo@notsip.book`
- `NotsipBook123!`

Demo transfer PIN:

- `123456`

## Android APK Wrapper

The Android app now packages the exact NotsipBook web UI instead of rebuilding the shell in a separate native codebase. The source of truth stays in the existing Next.js app, and Capacitor wraps the exported site into an installable APK.

Build commands:

- `pnpm android:build:debug`
- `pnpm android:build:release`
- `pnpm android:build:final`

What the Android build script handles for you:

- exports the current web app for packaged use
- syncs the Capacitor Android project
- uses the local JDK 21 toolchain
- retries around the Windows Gradle transforms-cache issue automatically

Current output paths:

- Debug APK: `android/app/build/outputs/apk/debug/app-debug.apk`
- Release APK: `android/app/build/outputs/apk/release/app-release.apk`

## LAN Deployment

1. Start the internal HTTPS QA stack with `pnpm qa:https:start`.
2. Open the app on the same machine at `https://127.0.0.1` or `https://localhost`.
3. For LAN clients, prefer a single hostname for the machine, for example `https://notsip`.
4. If you want the clean `https://notsip` URL, rename the host machine to `notsip` and reboot. On Windows this is the system computer name.
5. If your network supports mDNS or Bonjour, `https://notsip.local` is also supported without changing the app config.
6. API and docs are available on the same origin:
   - `https://notsip/api/v1/...`
   - `https://notsip/health`
   - `https://notsip/docs`
7. The internal wallet service stays private on the Docker network and is called only by the main API gateway.
8. Background workers process queued notifications, media jobs, creator rollups, and wallet outbox events.
9. Export the local CA certificate with `pnpm https:export-cert`. The file is written to `infra/certs/notsip-local-root.crt`.
10. Trust that certificate on the laptop and any phone you want to test from. Caddy also serves it at `http://notsip/local-ca.crt` for bootstrap download before redirecting everything else to HTTPS.
11. Run `pnpm qa:smoke` to verify auth, feed, realtime wiring, and queued infrastructure against the HTTPS QA baseline.

## Hostname Strategy

- The app no longer depends on a fixed LAN IP in browser-facing URLs.
- Caddy now terminates HTTPS locally with `tls internal`, redirects the supported HTTP hostnames to HTTPS, and still routes `/api`, `/storage`, `/socket.io`, `/health`, and `/docs` automatically.
- The frontend talks to the backend through relative `/api/v1` requests, so the same build works on `https://notsip`, `https://notsip.local`, `https://localhost`, or the optional `*.notsip.book` aliases.
- Cookies are host-only and marked secure by default, which keeps sessions stable once the local CA is trusted.
- CoreDNS is still available if you want `auth.notsip.book`, `app.notsip.book`, and `api.notsip.book`, but it is optional rather than the primary access path.

## Hotspot Reality

- Renaming the machine to `notsip` is the simplest option, but whether other devices resolve `https://notsip` depends on the client OS and the hotspot network.
- `https://notsip.local` can work well when mDNS is available, but some hotspots and mobile clients suppress multicast discovery.
- Because hostname discovery is handled by the operating system and the network, no Docker-only change can guarantee automatic discovery on every phone hotspot.
- What this repo now guarantees is that once a client can resolve the machine by any name, the app does not care which hostname it used.

## Hot Reload Through Caddy

1. Stop the app and API containers with `docker compose stop app api`.
2. Point Caddy at host-side dev servers:
   - PowerShell: `$env:APP_UPSTREAM='host.docker.internal:3000'; $env:API_UPSTREAM='host.docker.internal:4000'`
3. Restart only Caddy with `docker compose up -d --no-deps caddy`.
4. Run `pnpm dev`.
5. Keep testing through `https://notsip` so secure-context browser features still behave like production.

## API Modules

- Auth
- Verification
- Users
- Friends
- Followers
- Chats
- Messages
- Communities
- Posts
- Reels
- Updates
- Calls
- Notifications
- Search
- Media
- Settings
- Wallet gateway
- Moderation extras for blocking and reporting

## Runtime Shape

- `app`: Next.js frontend
- `api`: social API, websockets, gateway to wallet service
- `wallet`: internal payment service with immutable ledger entries
- `worker`: queued background processing
- `postgres`: primary database
- `redis`: cache, queues, and socket scaling transport
- `minio`: object storage for media uploads
- `caddy`: single-origin HTTPS reverse proxy

## Validation

- `pnpm db:generate`
- `pnpm test:unit`
- `pnpm validate`
- `pnpm build`
- `pnpm ops:check:production-env -- --file .env.production`

Pilot readiness, operational gaps, and external launch decisions are tracked in `PRODUCTION_READINESS.md`.
Operational procedures are in `docs/OPERATIONS.md`, free-tier external service setup guidance is in `docs/EXTERNAL_SERVICES.md`, and remaining human pilot actions are in `docs/PILOT_MANUAL_ACTIONS.md`.

## Notes

- Search endpoints use PostgreSQL full-text expressions.
- Realtime events are emitted over Socket.IO for presence, typing, calls, messages, notifications, and wallet transfer receipts.
- Upload clients now prefer presigned object-storage uploads and fall back to direct API upload only when object storage is unavailable.
- Media jobs create thumbnails and can generate streaming-friendly assets when `MEDIA_FFMPEG_PATH` or `ffmpeg` is available.
- Wallet transfers are processed by the dedicated wallet service and materialized back into chats through the main API and outbox worker.
- The current UI is wired to the live API for the major chat, feed, friends, followers, search, and auth surfaces.
