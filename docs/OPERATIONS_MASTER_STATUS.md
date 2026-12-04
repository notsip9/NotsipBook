# NotsipBook Operations Master Status

Last updated: 2026-11-10 09:59 Kigali (live production inspection and QA refresh).

> **Current authoritative evidence:** [Production QA Status — 2026-11-10](operations/QA_STATUS_2026-11-10.md). The 10 November snapshot supersedes prior top-state summaries; older dated sections are retained as historical evidence.

## Current state — 2026-11-10

- **Authoritative live snapshot:** [Production QA Status — 2026-11-10](operations/QA_STATUS_2026-11-10.md). This section supersedes the 8 November snapshot; older dated sections remain historical.
- Source of truth: private `notsip9/NotsipBook`, `main` at `f3e0977656013dc3165712ee645c4382eb31ca36`. New Vercel production deployment [dpl_5S9fPNaxiwjiZne1ZDmZ2fqGT8te](https://vercel.com/notsipbook/notsipbook/5S9fPNaxiwjiZne1ZDmZ2fqGT8te) is READY on that exact SHA.
- Canonical `notsipbook.vercel.app` is verified on the new Vercel project and exact deployment alias inventory. The old Vercel project remains present, but its exact domain inventory is empty and exact canonical-domain lookup returns not found. Do not delete it before all release gates pass and founder confirmation.
- Canonical HTTP checks: root, registration, manifest, `/api/health`, platform runtime, anonymous session, and Socket.IO polling handshake returned 200. Invalid public post/reel share IDs returned 404 as expected. Mobile viewport allows browser zoom.
- `/api/health` reports API `ok`, PostgreSQL `ready`, Redis `ready` with `SET` probe, and TURN configured. Anonymous session returns one STUN entry only and no TURN authentication fields. Authenticated ICE, TURN rotation/revocation, and real two-device calls remain unverified.
- Current-main CI run [42774222072](https://github.com/notsip9/NotsipBook/actions/runs/42774222072) passed install, Prisma generation, migrations, unit tests, source validation, production dependency audit, and production build. Keep issue #26 open for the remaining security/call evidence.
- **Production release-control gap:** Vercel deployment became READY at 07:18:33 UTC, before exact-main CI completed at 07:21:13 UTC. GitHub branch API reports `main.protected=false`; branch-protection read returned 403 and ruleset read returned 403 due plan restriction. Current audit passed, but successful audit/build are not demonstrably required before production promotion. Do not bypass the audit.
- Vercel runtime-error aggregation returned no errors in the last 24 hours; warning/error/fatal runtime logs returned no entries in the last 30 minutes. These limited Vercel windows do not establish zero backend errors.
- Direct Railway identity, environment/service status, metrics, HTTP request/5xx/latency data, and logs all require interactive input in this scheduled non-interactive run. The proxied health result is not a substitute for direct Railway verification. Current 5xx rate, p95/p99, API/PostgreSQL/Redis direct state, and media-volume integrity remain unverified.
- Historical 2026-10-13 baseline of 169/6,909 5xx (2.45%) remains unresolved. Media issue #6 remains open: reel-media `ENOENT`, durable object integrity, authenticated upload/playback/range seeking, and large-video performance were not verified. No media rows, files, objects, volumes, or production data were changed.
- Runtime reports posts, reels, statuses, messaging, voice, calls, wallet, communities, and operations enabled. This is feature-flag evidence, not authenticated end-to-end verification. Wallet issue #36 was closed after earlier disposable-account root/status checks returned 200; PIN, funded transfer, fee, and ledger invariants remain unverified.
- Vercel billing query for 1–10 November returned `costs_not_found`; this is unavailable cost evidence, not zero spend. Railway costs are unavailable. Gmail support access required interactive authorization; no complaints or customer replies were handled.
- No production configuration, credentials, database records, media, volumes, billing, or external customer communications were changed in this inspection.

## Prior state — 2026-11-08 (historical)

- Source of truth: `notsip9/NotsipBook`, `main` at `8a7fbb7c5cc8296a72ba58f1e41e0eea307190b9`.
- Exact-main GitHub Actions run [42393190291](https://github.com/notsip9/NotsipBook/actions/runs/42393190291) completed successfully: `Validate, Test, Build` passed, including production dependency audit and production build. Commit statuses for this SHA report Vercel and Railway API success.
- Vercel production deployment [dpl_2wrWKyj7ng9FTXXph27DLWXjcWMU](https://vercel.com/notsipbook/notsipbook/2wrWKyj7ng9FTXXph27DLWXjcWMU) is READY on the exact main SHA. The new Vercel project has verified `notsipbook.vercel.app` attached. The project/team is confirmed on the **Hobby** plan.
- Fresh anonymous canonical `GET /api/v1/auth/session`: HTTP 200, `authenticated:false`, one ICE-server entry, zero entries containing `username`, `credential`, or `credentialType`. No credential values were read or retained.
- Fresh canonical `GET /api/health`: HTTP 200; API `ok`, PostgreSQL `ready`, Redis `ready` with `SET` probe.
- Canonical Socket.IO polling handshake `/socket.io/?EIO=4&transport=polling`: HTTP 200. The live WebSocket upgrade and authenticated two-device calling flow were not tested in this check.
- PR #35 (Socket.IO trailing-slash proxy fix) is merged. PR #38 (wallet/API co-location supervisor) is merged. Issue #36 is closed after a production deployment reported `/api/v1/wallet/status` and `/api/v1/wallet` returning HTTP 200 for a fresh disposable account with zero balance. Transfer PIN setup, funded transfers, 0.1% fee calculation, and balanced ledger entries remain unverified.
- Vercel runtime-error aggregation returned no grouped errors in the last 24 hours. This is limited telemetry, not proof of zero application errors; the connected team is on Hobby and has shorter log retention.
- **Commercial-terms risk:** Vercel's current terms restrict Hobby to personal/non-commercial use. NotsipBook is a startup project intended for commercial operation. No plan change or billing action was taken; resolve this before commercial launch or move to a suitable host.
- **Release gate remains open:** issue #26 still tracks evidence of TURN credential revocation/rotation after the earlier exposure, authenticated TURN and real two-device calls, read-only media-volume/ENOENT integrity, and direct Railway service/log/metrics verification.
- Railway environment/service/deployment inventory calls still return `User input required` in this non-interactive run. The GitHub Railway status check is SUCCESS, but it is not a substitute for direct service, PostgreSQL, Redis, log, or media-volume inspection.
- GitHub reports `main` as unprotected with no required checks. The rulesets endpoint returned 403, so enforcement could not be independently inspected. The 8 Nov release evidence records that the Vercel production deployment became READY before the exact-main CI run's final update; the audit eventually passed, but deployment-before-final-CI is an unresolved release-control gap.
- Existing PRs #32 and #33 remain open drafts based on an older main SHA; this 8 Nov documentation PR is a clean current-main snapshot and does not merge or close those PRs.
- Growth desk refresh (2026-11-08 13:18 Kigali): `docs/GROWTH_DESK_RESEARCH_2026-11-08.md` now includes Startup Braga's Global Health Accelerator (deadline 23 Nov 2026 23:59 WET / 24 Nov 01:59 Kigali; cost/equity-free but four in-person Braga bootcamps, 75% attendance and documented market-validation evidence required; travel support and country eligibility need confirmation), an NHIC guided-visit discovery route, corrected Microsoft credit milestones and current Fly/Railway/DigitalOcean prices. timbuktoo remains the strongest Pan-African rolling accelerator; no new clearly eligible open cash grant was verified. YouTube and Instagram still have zero connected accounts; no Facebook publishing connector is exposed. No application, outreach, publication, spend or production change occurred.
- Provider metadata still reports the Vercel project's `live:false` and a latest preview pointer, while the deployment list confirms the exact-main production deployment `dpl_2wrWKyj7ng9FTXXph27DLWXjcWMU` is READY and targeted to production. Preserve this metadata discrepancy for follow-up; canonical smoke evidence remains in the QA report.
- No product code, credentials, patient data, media, database rows, Railway configuration, Vercel domains, billing, or production infrastructure were changed in this check.

## Historical status (2026-10-28 and earlier)

Owner's priority: stabilize the new production deployment, restore the canonical `https://notsipbook.vercel.app` hostname to the new Vercel project, verify production workflows, and only then retire the old Vercel project. Local hospital installation is explicitly out of scope for now.

## Source of truth and current verified provider state

- Production source repository: private GitHub repo `notsip9/NotsipBook`, branch `main`.
- New Vercel account: `notsip9@gmail.com`.
- New Vercel project ID: `prj_1Wnhts9DBP1p6B3w0Z9AKTKXKu8r`.
- New Vercel team ID: `team_zA8MHYbMr5dN3WPBtfuIHF7r`.
- Latest successful preview deployment (2026-10-23 09:04 UTC): `dpl_AkUrdDXMLKrLWebnMBAo3dWQmtym`, state `READY`, source commit `ebd09b9d16e5325cbc043e7bb4221c18a33baa30`; target is `null`, so it is not the production deployment. Project metadata points to a later duplicate deployment `dpl_AfJ14rDN7r7MvdbpbAhWwoqHC4Ft` in `CANCELED` state. Production-target deployment remains `dpl_5SYUrefvNJbXCsPeQnsh54K2UvCm` on older commit `bf01c86cc91a7132b5232d2c63c824d7be6bb273`.
- New project's verified project-domain list contains `notsipbook-ten.vercel.app`. The current successful preview has only alias `notsipbook-git-main-notsipbook.vercel.app`; `notsipbook-ten.vercel.app` is still attached to the older production-target deployment. Canonical `notsipbook.vercel.app` is absent from the new project's domain list.
- Canonical `notsipbook.vercel.app` remains associated with the old Vercel project at time of inspection. Do not assume it has been moved.
- Old Vercel project ID: `prj_fzh2A7ryiLpZEBShMoUXfV7eOWZq`, account `danpistondedieumuhanuzi@gmail.com`. Its latest deployment was reported `READY`, and its domain list includes `notsipbook.vercel.app`.
- Railway project: `NotsipBook`, project ID `c84f8ea9-7c2f-4ea4-9ce5-ef8fdac264ad`, production environment ID `a03c887c-7452-40de-b89c-62527621313a`.
- Last successful Railway inventory (21 October) reported API deployment `411ef6c5-aed2-4e18-83f2-8c58dd25af78` `SUCCESS`/online, with PostgreSQL and Redis online and no active issues. The 23 October Railway connector calls for status, environment inventory, deployments, logs and metrics all requested interactive input and could not be refreshed; treat the 21 October state as historical, not current.
- The new Vercel production runtime log request for a 24-hour window failed because Hobby-plan retention is shorter; this is not evidence of zero errors. Retry only within the available retention window.
- On 23 October, the latest successful preview `/welcome` and `/api/v1/platform/runtime` returned HTTP 200. An unauthenticated preview GET `/api/v1/auth/session` also returned HTTP 200 with `authenticated: false`, but its six `runtime.webrtcIceServers` entries included authentication fields on five entries; one also included `credentialType`. Values were deliberately not retained. This proves the serving API path still exposes TURN authentication material despite the merged source fix; the exact backend deployment/origin must be inspected before release.
- User reports from recent hands-on testing: posting recovered after changes; larger video uploads remain painfully slow. Voice-message status needs a fresh real test. These are reports, not independently reverified in this audit.

## Immediate critical path

1. Verify the new deployment through available production-safe tests: frontend HTTP response, login/session, post creation, image/video/reel publishing, media playback, messaging/calls where possible, and API health.
2. Inspect new Vercel project Git connection, environment-variable names/targets (never print secret values), API proxy origin, and Railway `APP_ORIGINS`; change only with evidence.
3. Confirm the canonical alias can be assigned to the new deployment in the `notsip9@gmail.com` account. Before moving it, record the old project/deployment details and ensure a rollback path.
4. Assign `notsipbook.vercel.app` to the new production deployment only when the preceding checks pass; verify DNS/alias mapping and repeat critical smoke tests through the canonical hostname.
5. Get the old Vercel project's deletion confirmation link and ask the founder to confirm in Vercel. The available integration requires the founder's final deletion action; never claim the project is deleted until provider state proves it.
6. Update this document with evidence, commits, deployments, test outcomes, blockers, and the next single action.

## Deployment and application checklist

### Frontend (Vercel / Next.js)
- [ ] Production deployment READY and source commit matches intended `main` commit.
- [ ] New project connected to `notsip9/NotsipBook` and production branch `main`.
- [ ] Build configuration, root directory, Node version, and environment targets are correct.
- [ ] API proxy points to the intended Railway API; verify without exposing secret values.
- [ ] Login page loads, static assets/manifest/service worker load, no redirect loop.
- [ ] Registration, login, session bootstrap, refresh/rotation, logout, and post-logout anonymity pass using disposable test accounts; clean up test data.
- [ ] No new production errors in available Vercel request/runtime logs.
- [ ] Canonical alias maps to the new project; repeat smoke tests through `notsipbook.vercel.app`.

### Backend / Railway / database
- [ ] API health endpoint reports healthy database and expected integrations.
- [ ] API service has one or more healthy replicas, latest deployment succeeds, and no repeated crashes.
- [ ] PostgreSQL is online; migrations are applied; backup/restore plan is known and tested before high-risk changes.
- [ ] Redis is online; connection and required cache/queue probes pass.
- [ ] Environment variables, allowed origins, cookie settings, proxy trust, CORS, rate limits, and service roles match the production architecture.
- [ ] Inspect API logs for auth, publishing, media, messaging, WebRTC, wallet, and database failures without disclosing secrets or user/clinical data.
- [ ] Document whether wallet and worker roles are required as separate services; do not assume their absence proves features are broken.
- [ ] Check storage volumes/capacity, retention, and durability; never delete volumes or production data as a troubleshooting shortcut.

### Posts, reels, voice, and media performance
- [ ] Publish text-only post and verify it appears in feed.
- [ ] Upload image and verify stored media remains readable.
- [ ] Upload small video and a representative larger video; record file size, transfer duration, publish response time, processing duration, and playback result.
- [ ] Check browser network timings and server logs to distinguish client transfer, API proxying, object storage, transcoding, thumbnail generation, and feed indexing.
- [ ] Verify retry/idempotency behavior and ensure failed uploads do not create duplicate posts or orphaned media.
- [ ] Test voice-message recording, upload, persistence, playback, retry, and relevant permissions.
- [ ] Prefer direct-to-object-storage/presigned uploads only after verifying storage credentials, access controls, CORS, lifecycle, and end-to-end behavior. Do not switch storage providers blindly.
- [ ] Verify media access controls and ensure private clinical/user content is not exposed publicly.

### Messaging, calls, notifications, and verification
- [ ] Test real-time messaging, reconnect/retry, delivery state, and unread counters.
- [ ] Test call setup, permissions, STUN/TURN relay, reconnect, and call termination on at least two devices/networks where possible.
- [ ] Confirm TURN configuration and usage/quota without sharing credentials.
- [ ] Verify notification delivery and background jobs that the current deployment actually uses.
- [ ] Test clinician/student verification review with non-sensitive test records; never put license IDs or identity-document contents in logs.
- [ ] Confirm privacy boundaries, permissions, and access controls before scaling the medical community.

### Security, privacy, and reliability
- [ ] Run repository CI, unit tests, validation, production dependency audit, build, database migration check, and production smoke tests before risky releases.
- [ ] Review dependency and secret-scanning alerts; never commit credentials or print environment values.
- [ ] Verify authentication cookies remain Secure, HttpOnly, host-only, and appropriately SameSite.
- [ ] Confirm CORS/origin allowlists, rate limiting, authorization checks, and upload size/type limits.
- [ ] Verify privacy-safe error logging and Sentry delivery if configured; account for current plan/log-retention limitations.
- [ ] Confirm backups and recovery procedures, and test restoration in a safe environment.
- [ ] Use the smallest reversible fix, run the relevant test, and verify the live workflow. Roll back if a production change worsens the service.

### Customer complaints and support
- [ ] Identify and connect an authorized support inbox/ticket source; no support channel is currently verified as connected by this status file.
- [ ] Triage each complaint by severity: outage/security/privacy first, account/access second, publishing/media and messaging next, then UX requests.
- [ ] Record reproducible steps, affected release, sanitized errors, impact, owner, status, and follow-up.
- [ ] Draft clear customer responses and avoid exposing another user's data.
- [ ] Do not claim to have replied to customers unless an authorized support connector is available and the send is confirmed.
- [ ] Escalate suspected clinical-data exposure, account takeover, payment errors, or data loss immediately.

### Monetization, wallet, banking, and payments
- [ ] Maintain an explicit record of current payment rails, account ownership, provider fees, limits, settlement, refunds, reconciliation, and failure handling.
- [ ] Test ledger invariants, idempotency, authorization, audit trail, reconciliation, and recovery before real-money activity.
- [ ] Pilot wallet deposits/withdrawals remain founder-managed unless approved, compliant rails and authorized operators are established.
- [ ] Never initiate transfers, approve payouts, change banking details, handle card/bank credentials, or automate real-money rails without explicit authorization, appropriate access, and reviewed safeguards.
- [ ] Review monetization only after reliability: institutional subscriptions, verified organization plans, ethical marketplace fees, or other evidence-based models; no deceptive billing or sale of sensitive health data.
- [ ] Track hosting/storage/egress/relay costs and free-tier limits; set alerts where providers support them.

### Human agents and operational governance
- [ ] Define real support/verification job descriptions, authorization scopes, training, escalation, quality metrics, confidentiality, and audit trails before recruiting.
- [ ] Use least-privilege accounts; no shared passwords or unlogged privileged actions.
- [ ] Do not hire people, make employment commitments, pay wages, or delegate access without founder approval and a defined budget/contract.
- [ ] Establish human coverage hours and escalation contacts; AI/scheduled tasks are not a staffed 24/7 operations center.

### Growth and product quality (after stabilization)
- [ ] Monitor onboarding completion, activation, retention, publishing success, time-to-first-response, call success, and support resolution time.
- [ ] Prioritize improvements by user impact, reliability, accessibility, mobile performance, and cost.
- [ ] Run small experiments and review evidence before broad product changes.
- [ ] Do not introduce major architectural/model/memory changes or irreversible migrations without explicit approval and a rollback plan.

## Scheduled operating cadence

Three enabled ChatGPT task automations were created on 2026-10-14:
- **NotsipBook Daily Health** — daily: production state, deployment/domain, Railway services, recent available errors, known media/call issues, safe diagnostics, and a factual status report.
- **NotsipBook Weekly Review** — every Monday: engineering, reliability, security, UX, support, costs, and prioritized fixes.
- **NotsipBook Monthly Risk Review** — first of each month: cost, backups, security/privacy, payments/wallet, support, monetization, and founder decisions.

These scheduled reviews are periodic checks, not continuous 24/7 monitoring. They cannot guarantee immediate incident response and cannot perform actions requiring missing provider access or human approval. The automations must report limitations honestly and must not imply customer support, hiring, banking, or payment actions occurred without verified execution.

## Current known blockers / next action
- Canonical alias `notsipbook.vercel.app` is still attached to the old Vercel project.
- New deployment is READY, but a full HTTP and end-to-end smoke test has not been verified in this audit.
- Vercel runtime log query failed for a 24-hour window because of Hobby retention limits; use an allowed recent window.
- Larger video upload performance still needs measurement and diagnosis.
- Old project deletion requires a Vercel dashboard confirmation step; do not delete until canonical cutover and smoke tests pass.
- Local PC/hospital installation is explicitly deferred by the founder and is not part of the current work.


## Latest verified production check — 2026-10-14

### Confirmed healthy
- New Vercel deployment `dpl_5SYUrefvNJbXCsPeQnsh54K2UvCm` is still marked `READY`, on commit `bf01c86cc91a7132b5232d2c63c824d7be6bb273`.
- Authenticated fetch of the new deployment's root returned HTTP 200 and rendered the NotsipBook sign-in page.
- `/api/v1/platform/runtime` returned HTTP 200 and a runtime feature payload.
- `/manifest.webmanifest` returned HTTP 200 with NotsipBook manifest metadata.
- Railway HTTP logs show successful `/v1/auth/session`, `/v1/platform/runtime`, `/v1/chats`, and Socket.IO requests in the sampled window.
- Railway's API service was online in the environment overview.

### Confirmed issues / risk
- Canonical alias assignment attempt to attach `notsipbook.vercel.app` to the new deployment failed with Vercel `alias_in_use`; the alias is still owned by old project `prj_fzh2A7ryiLpZEBShMoUXfV7eOWZq`. Do not claim the domain was changed.
- The Vercel integration provides a project-deletion link but requires the founder to confirm deletion in the Vercel dashboard. Keep the old project until the canonical cutover and critical workflow checks are complete.
- Railway HTTP metrics over the sampled 24-hour window reported 6,909 requests and 169 server 5xx responses (2.45%); this is a reliability issue, not a clean health result. The last-hour window had only one request, so its zero-error result is not statistically meaningful.
- The sampled 24-hour API latency metrics reached p95 21.561 seconds and p99 about 25 seconds in the worst bucket. This window may include long-lived Socket.IO polling; it is not a pure media-upload timing measurement.
- Railway HTTP logs include repeated 500 responses for a reel-media read because the expected local file was missing (`ENOENT`). This confirms at least one reel/media object has metadata or a URL that points to a missing file. Do not delete media rows or volumes as a workaround. Investigate storage mount history, object keys, volume contents, and database references using a safe, read-only diagnostic before choosing a repair.
- The media implementation reads local-backed media into a full buffer before returning it; this can contribute to memory/latency pressure for large media. Measure actual upload and playback stages before changing this path.
- The Railway API service's variable-name inventory does not include `S3_*` variables. Do not assume Cloudflare R2 or another object store is actively configured for the production API; verify storage mode safely without exposing any values.
- Vercel runtime logs for a 24-hour window were rejected due to Hobby-plan retention limits. This does not mean logs are clean. Use the allowed recent window or Railway request/deploy logs.

### Immediate next actions
1. Investigate the missing reel-media object and sample 5xx responses. Identify whether these are orphaned historical records, an incorrect path, or missing persisted data; preserve user content and production volumes.
2. Check the current API error rate and response latency again after filtering to recent traffic and request paths.
3. Complete disposable end-to-end smoke tests for registration/login/session refresh/logout and post/reel/media workflows on the new Vercel deployment.
4. After the new project passes the critical workflow gate, coordinate release of the canonical alias from the old project. The current alias assignment cannot succeed while the old project owns it.
5. Once `notsipbook.vercel.app` points to the new deployment and critical tests pass, use the old project's Vercel deletion confirmation page; final deletion must be confirmed by the founder in Vercel.


## Code change in progress — 2026-10-14

- Open PR: [#1 Fix missing local media responses](https://github.com/notsip9/NotsipBook/pull/1), branch `fix/missing-local-media-404`, commit `ac4e1991dcd5ae951a8d065b3394905f116d6530`.
- Change: map local filesystem `ENOENT` for media delivery to a controlled `404 Media object not found` instead of an unhandled `500`; add unit tests for the error classifier.
- Verified in CI: dependency installation, Prisma client generation, migrations in the CI test database, unit tests, and source validation all passed.
- CI production dependency audit failed and stopped the build gate. Audit reported 36 vulnerabilities (1 low, 10 moderate, 22 high, 3 critical). The critical findings include Next.js versions `>=16.0.0 <16.3.3` and `>=16.2.0 <16.3.6`, while the production package currently specifies Next.js `16.2.11`; another Next.js advisory requires `>=16.3.8`. High findings also include Fastify (<5.12.5), sharp (<0.35.5), and multiple transitive packages.
- Do not merge/deploy PR #1 while the required audit gate is red. The code change is not yet in production. The missing media bytes remain unrecovered even after the proposed 404 mitigation.
- Next security task: prepare a separate dependency remediation with lockfile regenerated by the package manager, run unit tests/validation/audit/build, and only then merge/deploy the media mitigation. Do not bypass the audit or hand-edit lockfile integrity data.


## Production operations check — 2026-10-15 (current provider inspection)

### Verified at this check
- New Vercel project `prj_1Wnhts9DBP1p6B3w0Z9AKTKXKu8r` under team `team_zA8MHYbMr5dN3WPBtfuIHF7r` exists. Its latest production deployment is `dpl_5SYUrefvNJbXCsPeQnsh54K2UvCm`, READY, from `bf01c86cc91a7132b5232d2c63c824d7be6bb273` (`Show actionable post publishing errors`), branch `main`.
- The new project's verified domains currently include `notsipbook-ten.vercel.app`; `notsipbook.vercel.app` is not listed on this project's domains. Do not move alias or delete old project yet.
- Railway production environment has all three services online: API (one running replica), PostgreSQL, and Redis. Environment overview reports no active issues, zero recent failed deployments, and no pending work.
- Current Railway API HTTP metric query for 24 hours returned 12 requests, zero 5xx, and 7 4xx. Latency samples show p95 50 ms and p99 50 ms in the latest bucket. Traffic volume is too small to prove the historical 5xx incident is resolved.
- Current package manifest still declares `next: 16.2.11`; lockfile contains many security overrides but this does not substitute for a passing production dependency audit and successful release gate. Keep the dependency-security issue open until the audit is demonstrably green for the exact candidate commit.
- The recent Railway log query returned startup/deployment messages rather than useful request-level HTTP entries, so it does not establish whether the missing reel-media `ENOENT` persists. No production media rows, files, volumes, or other data were modified.

### Outstanding critical blockers
1. Investigate and remediate the reported exposure of TURN credentials from anonymous session initialization. Treat credentials as potentially exposed; rotate through the authorized TURN provider and fix server-side exposure only after locating the exact implementation and adding regression tests. No credential rotation or code fix has been completed in this check.
2. Resolve dependency vulnerabilities using the package manager so the lockfile is valid, run the full required CI/audit/build gates, and deploy only a passing candidate. Do not bypass the audit gate.
3. Run authenticated end-to-end tests for login/session, post publishing, image/video/reel upload and playback, voice messages, and two-device calls. These workflows are not verified by infrastructure status alone.
4. Reproduce/diagnose the historical missing media object using read-only storage/database diagnostics. Preserve all production records and media volumes.
5. Only after all critical tests pass, coordinate canonical alias release from the old project, attach it to the new production deployment, verify through the canonical hostname, and then provide the old-project deletion confirmation link for founder action.

### Operational integrity
- No production code or configuration was changed during this check; no TURN secrets were rotated.
- No canonical domain change or project deletion was attempted.
- Do not claim 24/7 monitoring; current metrics are sampled provider observations, and the latest request count is very low.


## 2026-10-23 production inspection — urgent security finding

### Verified Vercel observations
- New project `prj_1Wnhts9DBP1p6B3w0Z9AKTKXKu8r` latest deployment `dpl_GVYnSotibEmCBiTzX2Uw3SPMFzDh` is READY on `main` commit `153be4e8681b603e1f7c0bbc41c870a7946aca0e`, but its target is null (preview), not production.
- The production-target deployment `dpl_5SYUrefvNJbXCsPeQnsh54K2UvCm` remains READY on older commit `bf01c86cc91a7132b5232d2c63c824d7be6bb273`.
- HTTP fetches of the temporary hostname's root, `/api/v1/platform/runtime`, and `/api/v1/auth/session` returned 200. A direct fetch of the latest preview's anonymous session endpoint also returned 200.
- **Critical: both anonymous session responses had `authenticated: false` and included `username`, `credential`, and `credentialType` fields on TURN entries in `runtime.webrtcIceServers`. Credential values are intentionally not recorded. Treat the live response as exposed until the server fix is deployed and verified.**
- Vercel grouped runtime errors reported none for the last 24 hours. The 24-hour runtime-log query failed at the API layer; it is not evidence of zero errors.
- Canonical `notsipbook.vercel.app` is verified on old project `prj_fzh2A7ryiLpZEBShMoUXfV7eOWZq`. Do not move it or delete that project until the security fix, dependency audit, and critical workflows pass.

### Security candidate and validation
- Branch: `security/anonymous-runtime-ice-servers`; initial fix commit: `d6678737cf4cb4c5c4a904d07a08425d59d6174c`.
- The fix strips auth fields from configured ICE servers for anonymous sessions and skips TURN credential generation when there is no user ID.
- Regression test file committed at `tests/webrtc-runtime-ice-servers.test.ts` in commit `949010a50d4d04c24103cf8810d069398f412230`; draft PR #25: https://github.com/notsip9/NotsipBook/pull/25. CI run #39922816825 is in progress. Security release issue: https://github.com/notsip9/NotsipBook/issues/26.
- CI status must be checked on the exact latest PR head. Do not merge or deploy until the production dependency audit and tests pass, then verify authenticated call setup.

### Railway and media limits
- Railway's connector required interactive input and could not be refreshed in this non-interactive run. The latest previously verified snapshot is 2026-10-21; current API/Postgres/Redis health, request counts, latency, and error logs remain unverified for 2026-10-23.
- The historical 2026-10-13 baseline of 169/6,909 5xx and the missing reel-media ENOENT incident remain unresolved at the storage-integrity level. No volume contents were inspected and no media rows, files, volumes, or production data were changed.

### Next action
1. Get passing CI for the exact security PR head, including dependency audit.
2. Deploy the reviewed fix to the new Vercel production target and verify the anonymous session response has no auth fields, then verify authenticated calling.
3. Refresh Railway health/HTTP metrics and inspect media storage read-only when the connection is authorized.
4. Only after critical smoke tests pass, restore the canonical domain and request founder confirmation before retiring the old project.


## Daily health audit — 2026-10-23 (fresh provider checks)

### Vercel / frontend
- New project `prj_1Wnhts9DBP1p6B3w0Z9AKTKXKu8r` still reports `live: false`.
- Latest deployment `dpl_GVYnSotibEmCBiTzX2Uw3SPMFzDh` is READY but has no production target; it was built from `153be4e8681b603e1f7c0bbc41c870a7946aca0e`. Current main is newer: `257e7b4056ccc83ce3b2209159b7eab5acf5776e` (documentation-only descendant of `f0d5f531e0a06c26d60f30a8cb41361512378f0e)).
- Production-target deployment `dpl_5SYUrefvNJbXCsPeQnsh54K2UvCm` remains on older commit `bf01c86cc91a7132b5232d2c63c824d7be6bb273`. Alias inspection shows `notsipbook-ten.vercel.app` assigned to that older production deployment; the latest preview has only the git-main alias.
- `https://notsipbook-ten.vercel.app/welcome`, `/login`, and `/manifest.webmanifest` returned HTTP 200. `/api/v1/platform/runtime` returned HTTP 200 with the expected runtime response keys, showing the API proxy can reach the backend. `/api/v1/health` and `/api/v1/platform/health` returned 404; these are not valid health-path evidence.
- Canonical `https://notsipbook.vercel.app/login` returned HTTP 200 via the old account. Provider metadata still assigns the canonical domain to old project `prj_fzh2A7ryiLpZEBShMoUXfV7eOWZq`; it is not on the new project's domain list.
- Vercel runtime-error aggregation reported no grouped errors in the last 24 hours; the 30-minute runtime-log query returned no records. Treat this as limited telemetry, not proof of no faults.

### Urgent security finding
- On 2026-10-23 at approximately 08:34 UTC, unauthenticated GETs to `/api/v1/auth/session` on both `notsipbook-ten.vercel.app` and the latest preview returned HTTP 200 with `authenticated: false`. Each response had six ICE-server entries; five contained `username` and `credential`, and one also contained `credentialType`. Credential values were not retained in this report.
- Keep issue #26 open: https://github.com/notsip9/NotsipBook/issues/26. A follow-up comment records the finding without credential values.
- PR #27 is now merged. Merge commit: `ebd09b9d16e5325cbc043e7bb4221c18a33baa30`; candidate head: `1ddec221b0f384070879ac66ef708b57d0882af6`. Workflow run `39926363699` has completed successfully on the candidate: frozen install, Prisma generation, migrations, unit tests, source validation, production dependency audit, and production build all passed. This is source/CI evidence, not proof that the serving backend has the fix.
- The exact-head CI run `39926363699` is complete and successful, including the production dependency audit and production build. Keep issue #26 open because the live anonymous session response still contains TURN authentication fields.
- Do not promote the preview to production, move the canonical domain, or retire the old project until the serving API's anonymous session response contains ICE URLs only, authenticated TURN/calling still works, and critical smoke tests pass.

### Railway / media
- Railway connector calls for environment inventory, health, deployments, HTTP metrics and logs required interactive input and were unavailable in this automated run. No fresh Railway state is claimed.
- The 13 October baseline (169/6,909 5xx) and missing reel-media ENOENT incident remain open historical blockers. No new media-integrity evidence was obtained; do not infer recovery from absent recent traffic.
- No production data, media rows, files, volumes, credentials, deployments, or domain assignments were changed.


## Daily health audit — 2026-10-23 09:04 UTC (automation recheck)

### Verified this run
- Main is now at documentation-only commit `10af438e6bf196af25ce8c27ab9703073d3036ab`, descending from the code merge `ebd09b9d16e5325cbc043e7bb4221c18a33baa30`. The latest successful Vercel preview `dpl_AkUrdDXMLKrLWebnMBAo3dWQmtym` remains READY on the code merge with `target: null`; a duplicate deployment is CANCELED. Production target remains older commit `bf01c86`.
- Direct authenticated fetch through Vercel’s deployment access returned HTTP 200 for preview `/welcome` and `/api/v1/platform/runtime`. The preview’s anonymous `/api/v1/auth/session` returned HTTP 200 with `authenticated: false`; its six ICE-server objects still contained authentication fields on five entries. Credential values were not retained or copied.
- Source `backend/src/lib/webrtc.ts` on `main` now strips credentials from anonymous ICE-server objects, and PR #27 is merged. Its exact-head CI run `39926363699` completed successfully through the production dependency audit and build. The live response therefore indicates the serving API path has not yet adopted the sanitized behavior (likely a stale backend deployment or proxy-origin mismatch; inspect rather than assume).
- Vercel’s grouped runtime-error query returned no clusters for 24 hours; the 30-minute error/warning/fatal log query returned no logs. These are limited observations and do not override the live security finding.
- Railway calls for current service status, environment inventory, deployment list, logs and metrics were blocked because the connector required interactive input in this scheduled run. No fresh Railway health or media-volume integrity claim is made.

### Release decision and next actions
- **HOLD production promotion and canonical-domain move.** Keep issue #26 open.
- Re-establish non-interactive/authorized Railway access, inspect API source/commit, proxy origin, and current deployment. Deploy the merged main backend fix only after verifying the intended service/source and rollback path.
- Re-test anonymous `/api/v1/auth/session` and assert no `username`, `credential`, or `credentialType` fields; then verify authenticated calling configuration and real two-device calls.
- Re-run read-only storage inventory and historical ENOENT investigation. The 13 October `169/6,909` 5xx baseline and missing reel object remain open; no media bytes or records were changed.
- Canonical `notsipbook.vercel.app` is absent from the new project's domain list and was freshly verified on old project `prj_fzh2A7ryiLpZEBShMoUXfV7eOWZq` using its correct account/team scope (`verified: true`). The canonical `/welcome` request returned HTTP 200 on 23 October. Do not move it until the serving backend is sanitized and critical smoke tests pass.
- No production data, media rows, files, volumes, runtime variables, deployments or domain assignments were modified in this run.


## Follow-up live checks — 2026-10-23 09:11:56.800 UTC

- A fresh request through the READY preview and the currently assigned temporary production alias `notsipbook-ten.vercel.app` returned HTTP 200 from `/api/health`. Sanitized health fields: service `notsipbook-api`, status `ok`, database `ready`, Redis configured with probe `SET`, and WebRTC TURN configured. This confirms the API health route is reachable through the Vercel rewrite; it does not prove all workflows or data integrity.
- A fresh anonymous GET to `/api/v1/auth/session` through BOTH the preview and temporary production alias returned HTTP 200 with `authenticated: false`, six ICE-server entries, and TURN authentication fields on five entries (one also had `credentialType`). Values were not retained. The live security exposure therefore persists on both routes despite the merged source fix and passing CI.
- The new Vercel project remains `live: false`; the successful code preview is READY with no production target. The current production-target deployment remains on older commit `bf01c86`. Canonical `notsipbook.vercel.app` is still verified on old project `prj_fzh2A7ryiLpZEBShMoUXfV7eOWZq`; its `/welcome` returned HTTP 200. No aliases were moved.
- Railway's authenticated connector still requires interactive input for deployment inventory, logs, metrics and volume inspection. API health is accessible through the Vercel rewrite, but the active Railway commit, fresh 5xx/latency rates and media-volume integrity remain unverified. Keep the historical 13 October `169/6,909` 5xx baseline and missing reel-media ENOENT incident open.
- Decision remains **HOLD**: do not promote the preview, change canonical-domain ownership or retire the old project until the live anonymous response is sanitized, authenticated calling and critical workflows pass, and storage integrity is assessed read-only.

## Daily health audit — 2026-10-28 07:42 UTC (fresh Vercel/GitHub checks; Railway administrative reads blocked)

### Verified frontend, deployment, and domain state
- New Vercel project `prj_1Wnhts9DBP1p6B3w0Z9AKTKXKu8r` still reports `live: false`. Project metadata's latest-deployment pointer is canceled deployment `dpl_AfJ14rDN7r7MvdbpbAhWwoqHC4Ft`; the latest successful preview is `dpl_AkUrdDXMLKrLWebnMBAo3dWQmtym`, READY on `ebd09b9d16e5325cbc043e7bb4221c18a33baa30`, `target: null`. The current production-target deployment remains `dpl_5SYUrefvNJbXCsPeQnsh54K2UvCm` on older commit `bf01c86cc91a7132b5232d2c63c824d7be6bb273`.
- Recent GitHub commits after the security merge are documentation-only; latest inspected main commit is `0b2c938cf1c99376a44886471776353c7e569a49`. The merged source helper `backend/src/lib/webrtc.ts` strips ICE auth fields for anonymous sessions. Workflow run `39926363699` has a successful `Validate, Test, Build` job, including the production dependency audit per the existing release-gate evidence.
- New project domain list includes `notsipbook-ten.vercel.app`; alias inspection confirms that temporary hostname is still on the older production-target deployment, while the successful preview has only `notsipbook-git-main-notsipbook.vercel.app`. Canonical `notsipbook.vercel.app` is still verified on old project `prj_fzh2A7ryiLpZEBShMoUXfV7eOWZq`. No alias or project was changed.

### Fresh HTTP/security verification — 2026-10-28 07:42 UTC
- `/api/health` returned HTTP 200 on the preview, temporary hostname, and canonical hostname. Sanitized health fields: API `ok`, database `ready`, Redis `ready`, TURN configured. Canonical hostname was fetched with the old account connection.
- Unauthenticated GET `/api/v1/auth/session` returned HTTP 200 with `authenticated: false` on all three hostnames. Each response contained six ICE-server entries; five included authentication fields (`username` and `credential`), and one also included `credentialType`. No credential values were retained in this report. **The live exposure persists despite the merged source fix and successful CI. Treat the currently configured TURN material as exposed.**
- Vercel grouped runtime-error query returned no clusters for 24 hours. A 30-minute error/fatal runtime-log query returned no logs; a one-hour query failed due to Hobby-plan retention. These are limited observations, not proof of no errors.

### Railway and media limits
- Current Railway environment inventory, service status, deployment list, and service list all returned `User input required` in this non-interactive run. No fresh direct status for API/PostgreSQL/Redis, current 5xx/latency metrics, Railway logs, or media-volume contents is claimed. The API health response above is only via Vercel proxy.
- The historical 2026-10-13 baseline of `169/6,909` 5xx and missing reel-media `ENOENT` remain unresolved as recovery/integrity claims. No read-only volume inventory was obtained; missing media bytes are not verified or recovered. Do not delete or rewrite media rows, files, volumes, or production data.

### Release decision and next actions
- **HOLD:** do not promote the preview, change canonical alias ownership, or retire the old project. Issue [#26](https://github.com/notsip9/NotsipBook/issues/26) remains open. A passing source audit is not production release clearance.
- Source inspection confirms `next.config.mjs` hardcodes the API rewrite origin to `notsipbook-api-production-ccf3a85b.up.railway.app`. The Vercel environment inventory also lists encrypted `API_PROXY_ORIGIN` variables, but the inspected rewrite does not read them. Treat the Railway service behind the hardcoded host as the primary target; do not change proxy or environment settings until its active deployment and rollback path are confirmed. Direct Railway inspection remains blocked in this non-interactive run. Deploy the sanitized backend only after confirming the intended service and rollback path, then rotate/revoke exposed TURN material and verify anonymous responses contain ICE URLs only plus authenticated calling/two-device setup.
- Inspect media storage read-only and establish whether the missing reel is recoverable. Run authenticated login, publishing, media upload/playback, voice, and two-device call smoke tests on the intended release.
- Only after those gates pass, promote the verified Vercel candidate, move `notsipbook.vercel.app`, repeat canonical-host smoke tests, and then provide the old-project deletion confirmation link for founder action.
- No production deployment, credentials, data, media, volumes, or domain assignments were changed in this run. No continuous monitoring is claimed.



## Weekly engineering, operations, product and growth review — 2026-11-09 08:11 UTC (10:11 Kigali)

### Vercel production and canonical domain — verified
- Connected Vercel identity selected for the new project: `notsip9@gmail.com`; team slug `notsipbook`. Team metadata did not return a plan field. A previous provider review recorded Hobby; confirm the live plan in the dashboard before commercial use.
- New project `notsipbook` (`prj_1Wnhts9DBP1p6B3w0Z9AKTKXKu8r`) has latest production deployment `dpl_9oNyEs67iAHHavTy28Ty5eR912fg`, READY, target `production`, created 2026-11-08T19:21:47.362Z. Deployment source is `main` commit `8b364a6070c8b47f75b4b8e01dcca88e3ac1d2c9` (`fix(wallet): add PLATFORM_FEE ledger entry type (#43)`).
- The new project's domain inventory returns `notsipbook.vercel.app` as `verified: true`. The old project still exists in the previous Vercel account, but its current project-domain inventory is empty. **Canonical ownership has moved to the new project; the old project has not been deleted.**
- Project metadata still reports `live: false` even though its latest deployment is READY with `target: production` and the canonical domain is verified. Treat this as a provider metadata discrepancy; do not use `live` alone as the release signal.
- Canonical `/api/health` returned HTTP 200 with API `ok`, database `ready`, Redis `ready` (SET probe), and WebRTC TURN configured. Canonical `/welcome` and `/login` both returned HTTP 200.
- Anonymous `GET /api/v1/auth/session` returned HTTP 200 and `authenticated: false`. It contained one ICE-server entry with URL(s) only; zero entries contained `username`, `credential`, or `credentialType`. The anonymous ICE-auth exposure reported on 28 October was **not reproduced on the canonical host on 9 November**. Keep issue [#26](https://github.com/notsip9/NotsipBook/issues/26) open until authenticated ICE setup, two-device calls, and the full release/security checks are verified.
- The current `/welcome` and `/login` HTML uses `width=device-width, initial-scale=1`; no `maximum-scale=1` or `user-scalable=no` restriction was present in the inspected viewport meta. This verifies the viewport declaration only, not a complete accessibility audit.
- Vercel runtime-error aggregation returned no error clusters in the selected seven-day window; a 30-minute error/warning/fatal runtime-log query returned no entries. These are bounded observations, not proof of zero errors. A 24-hour runtime-log query is outside the Hobby retention window (one hour).
- Vercel billing returned `costs_not_found`; no actual bill or usage total was established.

### GitHub, CI and deployments
- Latest `main` commit is `8b364a6070c8b47f75b4b8e01dcca88e3ac1d2c9`. Merged PRs: #41 (recruitment + MTN MoMo Collections), #42 (chat-transfer idempotency and 0.1% treasury fee), and #43 (PLATFORM_FEE ledger enum). The current Vercel production deployment is built from this commit.
- Current main's GitHub combined status reports Vercel and Railway provider checks as success. The last fully inspected GitHub Actions run, #42393190291, passed all 12 substantive steps including Prisma generation/migrations, unit tests, source validation, production dependency audit, and production build; that run predates the final #42/#43 wallet commits. No GitHub Actions workflow run was returned for the exact current main SHA, so do not claim the latest wallet commits have a fresh full audit/test/build result.
- Draft PR #44, `fix(payments): require explicit MTN MoMo enable flag`, adds a pure configuration guard and focused tests. CI run #42586270766 completed successfully: install, Prisma generation/migrations, unit tests, source validation, production dependency audit and production build all passed; its Vercel preview check also reports success. PR #44 is not merged or deployed.
- Existing documentation PRs #39 and #40 remain draft. This update is on PR #40's branch so the current master-status and growth-desk changes remain together; The Vercel preview for growth-doc commit `fd2ba86` succeeded; the subsequent status-only commit is awaiting its own preview check. PR #39 still contains overlapping, older status edits; do not merge both without reconciling them. No production code was changed by these documentation commits.

### Railway, media, messaging and authentication
- Direct Railway project/environment/service/deployment/log/metrics/staged-change reads returned `User input required` in this non-interactive run. No direct current Railway deployment SHA, API/Postgres/Redis service state, request error rate, latency, volume usage, backup schedule, or Railway bill is claimed.
- The canonical API health endpoint is reachable through the Vercel proxy and reports database and Redis ready. This is not a substitute for Railway administrative inspection or authenticated workflow tests.
- PR #35's Socket.IO proxy trailing-slash correction is in the merged main history. No two-device messaging, reconnect, voice-message, or call test was completed in this run.
- Login UI and anonymous session were checked; authenticated login, refresh, logout, admin provisioning, and session revocation were not exercised.
- Media storage integrity, missing reel object recovery, large-video upload/playback, range requests, and storage costs remain unverified because Railway reads and a real upload test were unavailable.
- Repository backup scripts exist, but scheduled-backup configuration and a successful restore test remain unverified.

### Wallet and mobile-money release safety — urgent
- Main now calculates a 0.1% chat-transfer fee (`PLATFORM_FEE_BPS = 10`) and debits `amount + fee`. The treasury wallet credit and `PLATFORM_FEE` ledger entry are written only when `PLATFORM_TREASURY_USER_ID` is present. The env schema declares this variable optional. If it is absent, the code path still debits the fee but does not credit a treasury wallet or create a corresponding fee ledger entry. Railway variable presence could not be checked; whether this condition is active in production is unknown. **Verify the variable and accounting ledger before allowing wallet transfers; do not run a real-money test.** Tracked as [issue #45](https://github.com/notsip9/NotsipBook/issues/45). Any decision to disable fees or transfers requires founder/finance approval.
- `MTN_MOMO_ENABLED` defaults to false in the env schema and `.env.example`, but main's `MomoCollectionsAdapter.isConfigured()` checks only the three provider credentials and does not use the flag. Draft PR #44 makes the declared flag an explicit fail-closed requirement. Verify Railway's intended flag value before merging; no payment request or deposit was made.
- `.env.example` defaults to MTN sandbox and `MTN_MOMO_ENABLED=false`. Integration documentation distinguishes EUR global-sandbox currency from RWF for Rwanda production. No production payment credentials were read, and no MTN sandbox or live transaction was initiated.

### Recruitment and applicant-data guardrail
- Canonical public `GET /api/v1/careers/jobs` returned six published contract roles. Public pay-model text includes commission, revenue share, and fixed compensation only when financially sustainable; the page also says no guaranteed earnings. These are live postings, not just draft seed data. No posting was changed and no application was submitted.
- The public careers form accepts name, email, country, skills, experience summary, portfolio/LinkedIn URLs, resume URL, voice-note URL, and preferred languages. Do not reuse this form for a community-ambassador expression of interest without a published privacy notice, clear purpose, access controls, retention/deletion process, and founder-approved terms. The separate ambassador brief must not promise employment, pay, commission, or equity and should collect only minimal contact/interest information.

### Growth pipeline and next actions
- Open/near-term: Startup Braga Global Health Accelerator closes 23 November 2026 at 23:59 WET (24 November 01:59 Kigali); timbuktoo HealthTech LaunchPad is rolling for December 2026 Cohort 2; EF Hult Prize 2026/27 is open to 2–4 currently enrolled degree-seeking students (all at least 18 by 28 February 2027), with open-application submissions due 28 February 2027 23:59 GMT. D-Prize's regular deadline is 15 November (extension 6 December) but is a poor fit because it funds new organizations distributing proven poverty interventions rather than a professional-network platform.
- Closed: 100x Impact's 2 November 2026 cycle and MIT Solve 2027 Global Health Challenge's 6 November 2026 deadline. UNHCR Refugee-led Innovation Fund remains externally closed; no 2026 call was verified. Inkomoko offers tailored advisory, market access and affordable capital for entrepreneurs in displaced communities; it is not a grant or a commitment to lend.
- Strategic discovery: NHIC's project-intake/visit route; UGHE Innovation Center; HealthTech Hub Africa (growth-stage thematic and impact criteria); Medtronic LABS' Rwanda digital-care ecosystem. No partnership or pilot is claimed.
- Investor watchlist: Africa Health Ventures (seed-stage, scale rather than pilots); Launch Africa (prefers B2B/B2B2C, commercial pilots and typically at least US$25k net MRR with 10%+ monthly growth); Novastar (large-scale inclusive African businesses, with health portfolio exposure). NotsipBook's pre-public-launch status makes immediate investor outreach premature.
- Cloud credits are non-cash and conditional: Cloudflare Tier 3 advertises US$10k for bootstrapped/self-funded startups under US$1m raised; AWS Activate Founders US$1k / Portfolio up to US$100k; Google for Startups Cloud offers stage-based credits up to US$350k; Microsoft describes an initial US$200 with earned milestones up to US$150k; Vercel for Startups up to US$30k with approved-partner, stage/timing and matching-domain requirements. No credit application, migration or paid upgrade was made.
- Detailed official-source pipeline, eligibility, tailored outreach drafts (not sent), three-week organic content calendar, video scripts/captions/creative briefs, and ambassador EOI/form questions are in `docs/GROWTH_DESK_RESEARCH_2026-11-08.md` on this branch.
- Publishing account check on 9 November: vidIQ returned zero authorized YouTube channels and zero connected Instagram accounts; no Facebook publishing connector was available. No posts were published or scheduled.

### Immediate next actions
1. Restore non-interactive Railway read access; verify active deployment, API/Postgres/Redis, logs, HTTP metrics, volume usage, backup schedule, and bill.
2. Verify presence/value-state (never print values) of `PLATFORM_TREASURY_USER_ID` and `MTN_MOMO_ENABLED`; resolve treasury accounting before any wallet transfer. Review PR #44 after CI and only merge once the intended production flag is confirmed.
3. Keep MTN MoMo disabled until the feature flag, callback security, production currency/merchant configuration, reconciliation, and approval are verified. No real-money tests.
4. Review the six published contract roles and decide whether their compensation language is approved; keep ambassador EOI separate and minimal.
5. Run authenticated login/session, messaging/reconnect, voice, two-device call, upload/playback/range, and mobile accessibility smoke tests using synthetic data.
6. Verify backup/restore and storage usage/costs. Only after the full release checklist passes should the old Vercel project be considered for retirement; it remains intact.
7. Prioritize Startup Braga eligibility/travel validation and timbuktoo; prepare Hult only if the team meets its student eligibility. No external outreach or applications without approval.

No production configuration, deployment, database, wallet, payment, media, volume, billing plan, social post, external message, or application was changed in this review. This is a point-in-time review, not continuous monitoring.


---

## Weekly review — 2026-11-09 (Africa/Kigali)

**Current state supersedes the 2026-11-08 snapshot below.** Detailed evidence is in [QA_STATUS_2026-11-09.md](operations/QA_STATUS_2026-11-09.md).

- **Canonical domain:** `notsipbook.vercel.app` is now verified on the new Vercel project and aliases its READY production deployment from main `8b364a6`. The old project has no domain assigned but remains intact. Do not delete it until authenticated workflows, media, messaging/calls, backup/restore and rollback checks pass.
- **Basic production health:** canonical root/login, API health, anonymous session, platform runtime and Socket.IO polling handshake returned HTTP 200. API reports database and Redis ready. Anonymous ICE response contains STUN only, with no authentication fields. This does not prove authenticated login or calls.
- **Build/CI:** Vercel production build succeeded. Current main has successful Vercel and Railway provider status checks. PR #44’s 17-step CI run passed tests, production dependency audit and build; PR #44 remains draft and adds the explicit MTN MoMo enable flag.
- **Financial blocker:** issue #45 remains open. The platform fee may be debited without a treasury ledger credit if treasury configuration is absent. Production configuration is not visible in this run; founder/finance must choose fail-closed versus keeping fees disabled. No payments were tested or initiated.
- **Media and calls:** issue #6 remains open; no fresh upload/large-video/range-stream test. Socket.IO polling works, but actual WebSocket, authenticated messaging, voice and two-device calls remain untested.
- **Operations access:** direct Railway reads required interactive authorization. Current volume use, logs/metrics, backup schedule/restore, service revision and bill remain unverified. Vercel billing returned `costs_not_found`, not a zero-cost confirmation.
- **Plan and recruitment:** Vercel account is Hobby; commercial-use suitability must be resolved before a commercial launch. Production careers API exposes six published roles and a form with optional resume/voice-note URLs; do not promote/collect more applications until the founder reviews data minimization and privacy controls.
- **Support/publishing:** Gmail support search required interactive authorization; no complaints were reviewed. vidIQ has zero YouTube channels and zero Instagram accounts; no Facebook publishing connector is available. No posts or external messages were sent.
- **Growth:** updated official opportunity pipeline, tailored outreach drafts, 10–28 November organic content calendar, three short-video scripts and ambassador guardrails are in [GROWTH_DESK_RESEARCH_2026-11-08.md](../GROWTH_DESK_RESEARCH_2026-11-08.md).

### Next actions
1. Restore Railway read access and verify live service, database, Redis, metrics, volumes, backups and cost.
2. Resolve the treasury-fee behavior with the founder/finance owner; review PR #44 and confirm the production MoMo flag before any collections.
3. Test authenticated login/admin, WebSocket/messaging/calls, media upload/playback/range and wallet flows using synthetic accounts only.
4. Review the public recruitment form and remove unnecessary applicant fields before further promotion.
5. Confirm Vercel commercial-use plan suitability; do not spend or upgrade without approval.
6. Preserve the old Vercel project until the new deployment passes the complete release checklist.


---

## Growth operations refresh — 2026-11-09 12:16 Africa/Kigali

### Current opportunity decisions
- **Startup Braga Global Health Accelerator:** open until 23 Nov 2026, 23:59 WET (24 Nov, 01:59 Kigali); five-month hybrid, cost/equity-free, but requires proof of concept plus evidence of market fit/validation, C-suite presence and 75% attendance for final-prize eligibility. Four bootcamps are in Braga; travel/accommodation support is not stated. Assess eligibility and travel before applying.
- **timbuktoo HealthTech LaunchPad:** rolling applications considered for December 2026 Cohort 2; MVP, committed founding team and defined African healthcare problem; up to 12 months incubation, no guaranteed cash grant/investment.
- **Hult Prize 2026/27:** possible only if 2–4 currently enrolled degree-seeking students form an eligible team (all 18 by 28 Feb 2027); open application deadline 28 Feb 2027. US$1m winner prize is milestone-based seed funding and may involve a warrant; not an unconditional grant.
- **CPHIA 2026 exhibition:** 10 Nov deadline; standard 9 sqm booth minimum US$4,500; early-stage pricing on request. Do not spend without written discounted/sponsored quote.
- **UNICEF Femtech Ventures 2.0:** 11 Nov deadline, up to US$100k equity-free, but requires an open-source frontier-tech solution, initial testing, measurable public real-time data and a specific women/girls health use case; not a fit for current NotsipBook proposition.
- MIT Solve 2027 closed 6 Nov; no application submitted. New Africa Fund AFI is officially closed. D-Prize's official page confirms the 2026 competition is live and offers up to US$20k for distribution of proven poverty interventions, but the current deadline was not exposed on the official page reviewed; secondary listings state 15 Nov/6 Dec registered extension. It is not a fit for this professional-network product.

### Current cloud/hosting decisions
- AWS Activate: Founders up to US$5k (starts at US$1k); Portfolio up to US$200k with Activate Provider organisation ID; pre-Series B, founded under 10 years, paid AWS account.
- Microsoft startup credits progress from US$200 to US$150k only with business verification and sustained paid Azure workload milestones; do not create unnecessary spend.
- Google Cloud pre-funded Start advertises US$2k/12 months for qualifying <24-month digital-native startups with MVP, clear business model, active website and matching domain email; unfunded stealth founders are told to wait until launch. Higher tiers up to US$350k require qualifying investment. Google’s official FAQ explicitly excludes businesses involving any regulated industry or sector; NotsipBook should not apply without written clarification that its professional-network use case is outside that restriction. An active public website and matching business-domain email are required, and unfunded stealth founders are told to wait until launch.
- Cloudflare Tier 3 advertises US$10k for bootstrapped/self-funded startups under US$1m raised, but general criteria also list funding within 12 months, live public website/social presence, for-profit status and matching business email. Clarify the conflict before applying.
- Railway official plans: Free $0/$1 monthly resource credit; Hobby $5 minimum/$5 usage; Pro $20 minimum/$20 usage. DigitalOcean starts $4/512 MiB; current Fly.io prices are $2.19/256 MiB, $4.39/512 MiB and $8.78/1 GiB; African public egress is $0.12/GB and provisioned volumes $0.15/GB-month. Compare full-stack costs using current resource requirements.
- **No credits, migration, upgrade or spend initiated.** Direct Railway plan/usage/log/backup reads still require interactive authorization.

### Fresh connected Vercel read — 9 Nov 2026
- Selected the notsip9@gmail.com Vercel connection, matching the repository's existing project owner. Team notsipbook is on **Hobby**.
- Project notsipbook (prj_1Wnhts9DBP1p6B3w0Z9AKTKXKu8r) reports live=false and its latest deployment pointer is dpl_7rVer7Ecd6YLYYj731HHMCKvxv1v READY with target=null (preview). This metadata is inconsistent with the actual production deployment record below.
- Production deployment dpl_9oNyEs67iAHHavTy28Ty5eR912fg is READY, target production, main commit 8b364a6070c8b47f75b4b8e01dcca88e3ac1d2c9; alias notsipbook.vercel.app is verified on the new project.
- Vercel billing charges read returned costs_not_found; this is **not** evidence of zero spend.
- Hobby terms restrict use to personal/non-commercial and include model-training/sharing terms for Hobby/trial Pro content. Do not use for commercial launch or confidential health data without an appropriate reviewed arrangement. No plan change or data migration occurred.

### Repository/CI evidence
- Main commit 8b364a6070c8b47f75b4b8e01dcca88e3ac1d2c9 has successful Vercel and Railway provider status checks. A successful provider status is not a substitute for direct Railway service/volume/backup/log inspection.
- Before this documentation refresh, PR #40 head 765cabcc83c852af3f636f5be599c55efbb37055 CI run #291 completed **success** with Vercel check success. A subsequent documentation commit advanced the PR to head 1bbd6185fb4963165d66739f5cac37e6d55bb20e (run #292 was in progress), followed by a status clarification at head 1b6f06e6326ab80da45ae1e2f89c6d91e3a32a87 (run #293 pending at the latest check). PR #40 remains open, draft and mergeable.
- PR #44 (MTN_MOMO_ENABLED explicit gate) remains draft/unmerged; CI run #285 passed all 17 steps including audit/build. Do not merge or enable live collections until the production flag is inspected and the intended value is approved.
- Issue #45 remains open: missing PLATFORM_TREASURY_USER_ID could allow a platform fee debit without treasury credit/ledger entry. Production variable state remains unknown. No real-money test or transfer.
- Issue #36 is closed after the read-only zero-balance wallet check, but PIN, funded transfer and balanced-ledger behavior remain unverified. Media issue #6 remains open; authenticated WebSocket/messaging/calls, upload/range/playback, large-video and missing-media recovery remain unverified.
- Direct Railway reads still require interactive authorization. Current wallet-service configuration, Railway volume use, backups, logs, metrics and actual bill remain unverified.

### Publishing check — 9 Nov 2026
- vidIQ YouTube connection (danpistondedieu@gmail.com): zero channels.
- vidIQ Instagram connections: zero accounts.
- No Facebook publishing connector and no YouTube publishing action exposed. Instagram Reel publishing exists but requires a connected account and explicit approval of exact creative/caption.
- No publication or scheduling occurred.

### Next actions
1. Assess Startup Braga validation evidence and travel feasibility; prepare timbuktoo Cohort 2.
2. Treat Hult Prize as conditional on an eligible student team; do not pursue UNICEF Femtech or D-Prize for the current product.
3. Ask NHIC whether a non-EMR professional collaboration layer belongs in its project-review scope; request a guided visit before any pilot proposal.
4. Keep CPHIA only as a pricing inquiry unless a written startup discount/sponsorship makes it affordable.
5. Restore Railway read access; resolve treasury fee behavior with founder/finance; complete wallet, authenticated call, media and backup/restore checks.
6. Resolve Vercel Hobby commercial-use suitability before commercial launch. Keep old project intact and do not change domains or production infrastructure.

No external applications, messages, candidate contacts, offers, hiring, payments, advertising, publication, domain changes, hosting migration or production changes were made in this review.

---

## Daily growth and operations review — 2026-11-10 11:56 Africa/Kigali

### Current source and deployment

- Latest main commit: `8974ceaeaa4fdf3993b57c030ce490793e5809c3` (PR #51).
- PR #51 is merged. It adds 4 MB resumable chunks for uploads over 5 MB, retry handling for recoverable direct/presigned upload steps, idempotency keys for chat transfers, stops forwarding a null client request ID, and prevents login/register redirects based on cookie presence alone.
- Latest Vercel production deployment: `dpl_7Uns9Moz98XD7CpRzT2fnEVfHgh7`, state READY, target production, source SHA matches current main `8974ceae`.
- Exact deployment alias inventory includes `notsipbook.vercel.app`; project domain inventory also includes the canonical domain. The current production deployment is therefore verified on the new project.
- Vercel project metadata still reports `live:false` even though its latest deployment is READY/production and the canonical alias is attached. Treat the exact deployment and alias records as serving evidence; do not treat the `live` metadata field alone as an outage.
- Vercel runtime-error aggregation returned no runtime errors for the last 24 hours. This does not prove zero backend errors or complete application health.
- GitHub combined statuses for current main show Vercel success and Railway API success. The workflow-runs lookup returned no GitHub Actions run for exact SHA `8974ceae`; do not claim a full GitHub Actions audit/build pass on this commit. The last explicitly confirmed full CI run was on the preceding main candidate `f3e0977`.

### Open product, security and financial blockers

- **Issue #26 — production security release gate remains open.** Anonymous session sanitisation and dependency audit/build were previously checked on an earlier candidate; authenticated calling and a real two-device call remain unverified. No new authenticated call was run in this review.
- **Issue #6 — media latency and durable storage remains open.** PR #51 improves chunked upload/retry paths, but no fresh end-to-end upload, publish, playback, byte-range, durable-object or large-video latency test was run. Preserve all existing media.
- **Issue #45 — treasury configuration remains open.** If `PLATFORM_TREASURY_USER_ID` is absent, code may debit the 0.1% platform fee without a treasury credit/ledger entry. Production variable state remains unknown. No wallet transfer or real-money test was performed.
- **PR #44 — MTN MoMo explicit enable flag remains open/draft/unmerged.** Do not enable collections until production flag/credentials, callback security and reconciliation are verified and approved. No MTN request or real-money test was performed.
- **Railway direct read-only inspection remains blocked** by an interactive-input requirement. Current service config, environment variables, CPU/RAM/disk/network metrics, HTTP error rates, deploy/runtime logs, volumes, backups and actual bill remain unverified.
- Vercel billing returned `costs_not_found`; this is unavailable billing evidence, not proof of zero spend.
- Last connected plan read (9 Nov) recorded the NotsipBook Vercel team on Hobby; the current team metadata read did not return plan details. Reconfirm before any commercial launch. Vercel Hobby terms restrict use to personal/non-commercial activity.

### Connected publishing accounts

- vidIQ YouTube connection: zero channels.
- vidIQ Instagram connection: zero accounts.
- No Facebook publishing connector is exposed.
- No content was published or scheduled.

### Next actions

1. Assess Startup Braga's market-validation evidence, Rwanda eligibility, legal-entity timing and four in-person travel requirements before its 23 Nov deadline; prepare timbuktoo Cohort 2 in parallel.
2. Ask NHIC for scope/guided-visit guidance and HTHA SIL whether a non-EMR professional platform is within its standards/sandbox scope.
3. Correct the Vercel Hobby commercial-use mismatch before any commercial launch; no plan change without founder approval.
4. Restore authorized Railway reads; inspect service, database, Redis, storage, backups, metrics and costs read-only.
5. Complete authenticated login/session, two-device calls, media upload/playback/range, voice and wallet tests using synthetic accounts only.
6. Resolve issue #45 and review PR #44 with founder/finance approval before any payment enablement.
7. Keep the old Vercel project intact until the full release gate passes and the founder confirms retirement.

No production configuration, credentials, database, media, volumes, billing plan, domains, external messages, applications, agent hiring/payment, advertisements or social publishing were changed in this review.

---

## Vercel healthcare-data terms clarification — 2026-11-10

- The last connected plan check (9 Nov) recorded the NotsipBook Vercel team on Hobby; the current team API read did not return a plan, so re-confirm before launch.
- Vercel's Terms of Service last updated 19 Oct 2026 restrict Hobby to personal/non-commercial use. Hobby/trial Pro content may be used for AI model training and shared with third parties for that purpose.
- Vercel's terms prohibit hosting HIPAA-protected health information without prior written approval. The Pro plan lists a US$350/month HIPAA BAA add-on; neither a paid plan nor BAA alone establishes compliance.
- No patient data is intended for the current product scope, no patient data was used in this review, and no plan upgrade or production change was made.

Official sources: https://vercel.com/legal/terms and https://vercel.com/docs/plans/pro-plan



---

## Daily production operations — 2026-11-11 10:36 Africa/Kigali

### Vercel production and canonical domain

- Current `main`: `8974ceaeaa4fdf3993b57c030ce490793e5809c3` (PR #51).
- New Vercel production deployment `dpl_7Uns9Moz98XD7CpRzT2fnEVfHgh7` is READY, target `production`, and built from the exact current main SHA.
- Exact alias lookup maps `notsipbook.vercel.app` to that deployment and new project `prj_1Wnhts9DBP1p6B3w0Z9AKTKXKu8r`; project-domain lookup reports verified. The old project `prj_fzh2A7ryiLpZEBShMoUXfV7eOWZq` still exists with a READY production deployment, but its exact project-domain inventory is empty and its exact canonical project-domain lookup returns 404; the old project summary still carries a stale `notsipbook.vercel.app` string. The old project was not changed or deleted.
- Project metadata still reports `live:false`; its latest-deployment pointer is a READY preview on the documentation branch, while the exact production deployment/alias records point to the current main deployment. Treat this as a metadata/pointer inconsistency, not an observed frontend outage.
- Canonical root, login, manifest, `/api/health`, platform runtime, anonymous session and Socket.IO polling handshake returned HTTP 200. API health via the Vercel proxy reports API OK, PostgreSQL ready and Redis ready/SET. The runtime reports posts, reels, messaging, voice, calls, registration and wallet transfers enabled.
- Anonymous session is unauthenticated and contains one STUN-only ICE entry; zero `username`, `credential` or `credentialType` fields were present. Socket.IO polling advertises WebSocket upgrade; this is not an authenticated two-device call test.
- Unknown public `/p/:id` and `/r/:id` IDs return HTTP 404. Root viewport allows normal zoom.
- Vercel runtime-error aggregation returned no clusters in the last 24 hours; the 30-minute error/fatal runtime-log query returned no records. Build completed; the log contains a Sentry import deprecation warning and a missing build-cache notice. These observations do not establish zero backend errors.

### GitHub CI, release pipeline and security

- Exact-main CI run [42784764054](https://github.com/notsip9/NotsipBook/actions/runs/42784764054) passed, including frozen install, Prisma generation/migrations, unit tests, source validation, production dependency audit and production build.
- The Vercel production deployment became READY at 08:44:03Z; exact-main CI completed at 08:46:24Z. GitHub reports `main.protected:false`; branch-protection read is denied to this integration and repository-ruleset read is plan-restricted. This deployment was therefore not demonstrably gated on CI completion. Track in [issue #54](https://github.com/notsip9/NotsipBook/issues/54).
- Manual Release run [42786974023](https://github.com/notsip9/NotsipBook/actions/runs/42786974023) passed source validation but failed the Android App Bundle build. Native static export sets `NEXT_OUTPUT_MODE=export`, which conflicts with force-dynamic public share route `/p/[id]` (and the matching reel route). APK/AAB packaging and upload were skipped; no release artifact was produced. Track in [issue #52](https://github.com/notsip9/NotsipBook/issues/52).
- The manual Release workflow does not run `pnpm audit --prod` in its shared validation job and contains an Android fallback that generates a temporary keystore when the production keystore secret is absent. Track in [issue #53](https://github.com/notsip9/NotsipBook/issues/53).
- Draft [PR #55](https://github.com/notsip9/NotsipBook/pull/55) adds the production dependency audit to Release validation and removes the ephemeral Android signing fallback. Its CI run [42989683470](https://github.com/notsip9/NotsipBook/actions/runs/42989683470) failed at the new audit step with one LOW advisory in transitive `fast-xml-parser`: the lockfile resolves `5.7.2`, vulnerable through `5.11.2`, patched from `5.11.3` (AWS SDK S3 dependency tree). Unit tests/source validation passed before the audit; production build was skipped. The earlier main CI pass predates this later advisory result and is no longer sufficient evidence that the current dependency tree is audit-clear. Keep PR #55 draft/unmerged; update the dependency using pnpm and regenerate the lockfile (never hand-edit integrity data). The PR changes only the workflow on a separate branch; main/production were not changed.
- [Security issue #26](https://github.com/notsip9/NotsipBook/issues/26) remains open: anonymous ICE sanitisation and exact-main audit/build are verified, but TURN rotation/revocation evidence and authenticated two-device calling remain outstanding.

### Railway, media and application workflows

- Fresh canonical `/api/health` response (proxied through Vercel) reports PostgreSQL and Redis ready. GitHub's Railway API status check is SUCCESS.
- Direct Railway project/environment/service reads, deployment inventory, variables, logs, volume inventory, resource metrics, HTTP request counts, 5xx rate and latency percentiles still require interactive authorization in this scheduled run. Do not represent the proxied health response as independent Railway verification.
- Current 5xx rate and p95/p99 latency are unavailable. The historical 2026-10-13 baseline `169/6,909` (2.45%) remains unresolved.
- PR #51 adds 4 MB resumable upload chunks for files over 5 MB and retry handling for recoverable direct/presigned upload failures. Its post-deploy >5 MB upload and chat-transfer checks remain unchecked. No authenticated post/reel upload, playback, range-seek, voice-message persistence or two-device call test was run.
- The missing reel-media `ENOENT` incident and persistent media/object-storage integrity remain unresolved because direct Railway storage inspection was unavailable. No media rows, files, objects, volumes or production data were deleted or modified.
- Runtime feature flag `wallet.transfers` is enabled. Current source debits the sender for amount plus a 0.1% fee, while treasury credit/fee ledger entry is conditional on `PLATFORM_TREASURY_USER_ID`. Railway variable/account state is unknown, so this is a configuration-dependent risk, not a confirmed loss. [Issue #45](https://github.com/notsip9/NotsipBook/issues/45) remains open; no wallet transfer or financial action was performed.

### Support, cost and operational limits

- Gmail complaint search required interactive authorization; no support messages were reviewed and no customer replies were drafted or sent.
- Vercel billing charges returned `costs_not_found`; team metadata did not expose the current plan. This is unavailable cost evidence, not zero spend. Railway costs remain unavailable.
- No production configuration, credentials, database, media, volumes, wallet balances, payment settings, canonical domain, deployment, billing plan, customer communications or old Vercel project were changed.
- This is a point-in-time inspection, not continuous monitoring.

### Next actions

1. Restore direct Railway read authorization and verify API/PostgreSQL/Redis, current 5xx/latency, logs, volumes and media integrity.
2. Complete the release workflow audit/signing PR #55 and separately resolve Android static-export compatibility in issue #52.
3. Enforce a production Vercel promotion gate on the exact successful main CI result (issue #54); do not bypass the dependency audit.
4. Verify TURN material rotation/revocation, authenticated ICE and real two-device calls.
5. Complete authenticated post/reel uploads above 5 MB, publication, playback/range seeking, voice messaging and media durability tests.
6. Verify treasury configuration and ledger reconciliation with the founder/finance owner before treating wallet transfers as production-ready; do not run real-money tests.
7. Retire the old Vercel project only after all critical release gates pass and the founder confirms.
