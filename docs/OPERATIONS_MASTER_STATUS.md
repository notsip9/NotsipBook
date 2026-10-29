# NotsipBook Operations Master Status

Last updated: 2026-10-29
Owner's priority: stabilize the new production deployment, restore the canonical `https://notsipbook.vercel.app` hostname to the new Vercel project, verify production workflows, and only then retire the old Vercel project. Local hospital installation is explicitly out of scope for now.

## Source of truth and current verified provider state

- Production source repository: private GitHub repo `notsip9/NotsipBook`, branch `main`.
- New Vercel account: `[founder account email redacted]`.
- New Vercel project ID: `prj_1Wnhts9DBP1p6B3w0Z9AKTKXKu8r`.
- New Vercel team ID: `team_zA8MHYbMr5dN3WPBtfuIHF7r`.
- Latest successful preview deployment (2026-10-23 09:04 UTC): `dpl_AkUrdDXMLKrLWebnMBAo3dWQmtym`, state `READY`, source commit `ebd09b9d16e5325cbc043e7bb4221c18a33baa30`; target is `null`, so it is not the production deployment. Project metadata points to a later duplicate deployment `dpl_AfJ14rDN7r7MvdbpbAhWwoqHC4Ft` in `CANCELED` state. Production-target deployment remains `dpl_5SYUrefvNJbXCsPeQnsh54K2UvCm` on older commit `bf01c86cc91a7132b5232d2c63c824d7be6bb273`.
- New project's verified project-domain list contains `notsipbook-ten.vercel.app`. The current successful preview has only alias `notsipbook-git-main-notsipbook.vercel.app`; `notsipbook-ten.vercel.app` is still attached to the older production-target deployment. Canonical `notsipbook.vercel.app` is absent from the new project's domain list.
- Canonical `notsipbook.vercel.app` remains associated with the old Vercel project at time of inspection. Do not assume it has been moved.
- Old Vercel project ID: `prj_fzh2A7ryiLpZEBShMoUXfV7eOWZq`, account `[founder account email redacted]`. Its latest deployment was reported `READY`, and its domain list includes `notsipbook.vercel.app`.
- Railway project: `NotsipBook`, project ID `c84f8ea9-7c2f-4ea4-9ce5-ef8fdac264ad`, production environment ID `a03c887c-7452-40de-b89c-62527621313a`.
- Last successful Railway inventory (21 October) reported API deployment `411ef6c5-aed2-4e18-83f2-8c58dd25af78` `SUCCESS`/online, with PostgreSQL and Redis online and no active issues. The 23 October Railway connector calls for status, environment inventory, deployments, logs and metrics all requested interactive input and could not be refreshed; treat the 21 October state as historical, not current.
- The new Vercel production runtime log request for a 24-hour window failed because Hobby-plan retention is shorter; this is not evidence of zero errors. Retry only within the available retention window.
- On 23 October, the latest successful preview `/welcome` and `/api/v1/platform/runtime` returned HTTP 200. An unauthenticated preview GET `/api/v1/auth/session` also returned HTTP 200 with `authenticated: false`, but its six `runtime.webrtcIceServers` entries included authentication fields on five entries; one also included `credentialType`. Values were deliberately not retained. This proves the serving API path still exposes TURN authentication material despite the merged source fix; the exact backend deployment/origin must be inspected before release.
- User reports from recent hands-on testing: posting recovered after changes; larger video uploads remain painfully slow. Voice-message status needs a fresh real test. These are reports, not independently reverified in this audit.

## Immediate critical path

1. Verify the new deployment through available production-safe tests: frontend HTTP response, login/session, post creation, image/video/reel publishing, media playback, messaging/calls where possible, and API health.
2. Inspect new Vercel project Git connection, environment-variable names/targets (never print secret values), API proxy origin, and Railway `APP_ORIGINS`; change only with evidence.
3. Confirm the canonical alias can be assigned to the new deployment in the `[founder account email redacted]` account. Before moving it, record the old project/deployment details and ensure a rollback path.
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


## Growth desk review — 2026-10-23

### Funding and partner research (official pages checked 2026-10-23)

- **Highest-priority programme:** UNDP timbuktoo HealthTech LaunchPad is accepting rolling applications for quarterly cohorts; the official call says applications received now are considered for Cohort 2 (December 2026), with exact dates to be announced. Published requirements include a working prototype/MVP, committed founding team, defined healthcare challenge and scalability potential. Support is incubation/mentorship/ecosystem access; no grant or investment is guaranteed. Official call: https://www.undp.org/rwanda/blog/call-applications-pan-african-timbuktoo-launchpad-healthtech-startups
- **Conditional/low-fit:** Villgro Africa's funding-call index lists MORE HEALTH for Africa Cohort 3 as open, but the linked page displays no closing date. It advertises grants up to €80,000 and requires roughly US$300,000 annual revenue, 100,000 people reached, a dedicated team and a plan to raise US$1M+ next year. Do not represent NotsipBook as eligible without evidence. Official page: https://villgroafrica.org/funding_calls/more-health-for-africa-program-mhfa-cohort-3/
- **Not a fit despite imminent deadline:** coElevate Fund 2 Cycle 2 closes 31 October 2026 (West Africa Time), offers US$5,000–10,000 milestone-linked capital for 10–20% equity, and targets registered West African ventures in WASH/Pharma R&D (also considering PharmaTech/NCDs). Rwanda-based general professional-community software is outside the stated geographic/focus scope. Official page: https://coelevate.sfhaccess.com/
- **Cloud credits to screen, not assume:** Cloudflare Tier 3 advertises US$10,000; AWS Activate Founders up to US$5,000; Google Cloud Start US$2,000 for 12 months; Microsoft for Startups advertises up to US$150,000 over time for eligible startups and up to US$200,000 for eligible Investor Network-backed startups; Vercel for Startups advertises up to US$30,000 but requires an approved partner, proof of affiliation and a payment method. Eligibility, credit history and post-credit billing must be checked before applying.
- **Low-cost hosting:** Railway publishes Hobby at US$5/month minimum (includes US$5 usage) and Pro at US$20/month minimum (includes US$20 usage); overages apply. Vercel Hobby is restricted to personal/non-commercial use, so confirm the account plan before commercial public launch. Cloudflare R2 includes 10 GB-month standard storage, 1M Class A and 10M Class B operations monthly, with no internet egress fee; do not migrate production media until storage/access/backup design and missing-media integrity are verified.
- **Potential discovery routes, not partners:** Rwanda NHIC innovation submission, Rwanda Medical Association, Rwanda Health Informatics Alliance, UGHE Innovation Center, King Faisal Hospital Rwanda and Partners In Health/Inshuti Mu Buzima. Proposed first step is a short, nonbinding workflow-discovery session with synthetic data only. No institution was contacted.
- **Investor fit:** Seedstars Africa Ventures publicly states US$250k–2M initial investments and preference for post-revenue companies with demonstrated growth. Launch Africa prefers B2B/B2B2C and commercial pilots, with stated preference for US$25k net MRR and 10%+ month-over-month growth. Treat both as watchlist prospects until actual demand/traction evidence exists.

### Release and publishing decision

- **HOLD public promotion.** Current Vercel provider inspection at 11:56 Kigali time on 2026-10-23: new project `prj_1Wnhts9DBP1p6B3w0Z9AKTKXKu8r` reports `live: false`; its latest deployment is CANCELED, while the latest READY deployment is preview-only (`target: null`). Production-target deployment remains older commit `bf01c86cc91a7132b5232d2c63c824d7be6bb273`. The canonical `notsipbook.vercel.app` domain remains attached to old project `prj_fzh2A7ryiLpZEBShMoUXfV7eOWZq`; no alias or project was changed.
- The latest master-status live check (2026-10-23 09:11 UTC) recorded anonymous `/api/v1/auth/session` responses on the preview and temporary production alias still exposing TURN authentication fields in five ICE-server entries. Values were not retained. This is a **critical release blocker** until a fresh anonymous response proves credential fields are absent and authenticated two-device calling passes.
- Railway status/inventory/deployment/log/metric connector calls on this run all required interactive input and could not be refreshed. Treat the previous Railway health report as historical; do not claim current service health.
- Connected publishing checks: vidIQ reports no authorized YouTube channels under the connected account; Instagram connected-account list is empty; no Facebook publishing connector is available. Nothing was published or scheduled.
- No application, investor/institution outreach, candidate contact, hiring, offer, payment, ad spend, production configuration, domain change, or project deletion occurred.

### Next actions

1. Resolve and freshly verify the anonymous ICE/TURN credential exposure on the actual serving API/origin; preserve the old domain/project and do not promote the preview.
2. Re-establish non-interactive Railway access and recheck service/deployment/log/media state.
3. Prepare the timbuktoo fact pack from verified founder/team/business evidence; do not claim submission until the form confirms success.
4. Use the detailed growth-desk report in this PR as a review draft. Connect intended publishing accounts and approve exact content before publication.

## Daily health audit — 2026-10-24 07:50 UTC

- **Fresh frontend HTTP checks:** authenticated Vercel fetches returned HTTP 200 for `https://notsipbook-ten.vercel.app/welcome`, `/api/health`, and `/api/v1/platform/runtime`. The health payload reports API `ok`, database `ready`, Redis probe `SET` ready, and TURN configured. This confirms reachability through the Vercel rewrite only; it does not identify the serving Railway code revision.
- **Security remains urgent and reproducible:** anonymous GET `/api/v1/auth/session` returned HTTP 200 with `authenticated: false` on both `notsipbook-ten.vercel.app` and the latest READY preview URL. Each response contained six ICE-server entries; five contained authentication fields (`username` and/or `credential`, with `credentialType` also present). Values were not captured. Main's merged helper at `ebd09b9d16e5325cbc043e7bb4221c18a33baa30` strips these fields for anonymous users and exact-candidate CI run `39926363699` passed, so the live behavior indicates a stale backend or proxy-origin mismatch; do not assume which until Railway deployment/source is inspected.
- **Vercel deployment/alias state:** project `prj_1Wnhts9DBP1p6B3w0Z9AKTKXKu8r` still reports `live: false`. Latest deployment `dpl_AfJ14rDN7r7MvdbpbAhWwoqHC4Ft` was CANCELED on commit `ebd09b9`; READY preview `dpl_AkUrdDXMLKrLWebnMBAo3dWQmtym` uses the same commit but has no production target. `notsipbook-ten.vercel.app` remains aliased to production deployment `dpl_5SYUrefvNJbXCsPeQnsh54K2UvCm` on older commit `bf01c86`. The canonical `notsipbook.vercel.app` remains verified on old project `prj_fzh2A7ryiLpZEBShMoUXfV7eOWZq`; its `/welcome` returned HTTP 200. No alias was moved.
- **Vercel logs:** grouped runtime errors returned no clusters for the last 24 hours; the 30-minute error/warning/fatal log query returned no records. These are limited telemetry and do not clear the live security finding.
- **Railway access limitation:** current environment inventory, service status, deployment history, HTTP logs, 5xx/latency metrics, and volume inspection all returned “User input required” in this non-interactive run. Therefore current Railway service state, active API commit, recent 5xx/latency, and media-volume integrity remain unverified. API health through the Vercel proxy is not a substitute for those checks.
- **Media incident remains open:** historical 2026-10-13 baseline `169/6,909` 5xx and missing reel-media `ENOENT` are not proven recovered. No recent matching error data is not proof of media integrity; no media rows, files, volumes, or production data were deleted or rewritten.
- **Release decision: HOLD.** Keep issue #26 open. Do not promote Vercel preview, move canonical domain, or retire the old project until Railway source/deployment is verified, anonymous session responses contain no ICE authentication fields, authenticated calling and critical posts/reels/media/voice workflows pass, and media storage is assessed read-only. Dependency audit CI passed on the candidate, but live production clearance remains unproven.
- No production deployment, runtime variable, credential, data, media, volume, or domain assignment was changed in this run. This is a point-in-time check, not continuous monitoring.


## Growth Desk refresh — 2026-10-24

### Current official-opportunity triage
- **UNDP timbuktoo HealthTech LaunchPad:** official call checked 2026-10-24; applications remain rolling for quarterly cohorts, with Cohort 2 planned for December 2026 and exact dates unannounced. Requires an Africa-based/targeting HealthTech startup, working prototype/MVP, committed founding team, clear healthcare challenge, and scale potential. Offers up to 12 months of hybrid incubation, mentors, network and investment-readiness support; it does not guarantee a grant or investment. Current call does not state an application fee, and in-person travel is not automatically covered. Official source: https://www.undp.org/rwanda/blog/call-applications-pan-african-timbuktoo-launchpad-healthtech-startups
- **Villgro Africa MORE HEALTH for Africa Cohort 3:** official funding index still lists the call as open; current cohort page advertises grants up to €80,000 but sets demanding thresholds including roughly US$300,000 annual revenue, reach of 100,000 people, a dedicated team and a plan to raise US$1M+ in the next year. No closing date is displayed. Not a priority without evidence that NotsipBook meets these requirements. https://villgroafrica.org/funding_calls/more-health-for-africa-program-mhfa-cohort-3/
- **coElevate / SFH Access Catalytic Fund:** deadline 2026-10-31 (West Africa Time), but published geography/sector focus is West Africa and WASH/pharmaceutical R&D, with some PharmaTech/NCD consideration. Not a fit for this Rwanda-based general professional-community platform. Do not spend application effort.
- **Closed calls to avoid:** WHO AFRO/TDR Impact Grants deadline was 2026-09-15; WHO/IBP SPARK deadline was 2026-10-09; Rwanda iAccelerator Phase 7 closed 2026-04-30; Wellcome Infectious Disease Clinical Trial Development Award deadline was July 2026. These are not current open routes.
- **Conclusion:** no open, no-fee direct cash grant with a clearly verified fit was found this run. Prioritize timbuktoo and low-cost, nonbinding institutional discovery.

### Credits / hosting triage
- **Cloudflare for Startups:** current Tier 3 page advertises US$10,000 credits, but the page's general eligibility list includes a “funded within the last 12 months” condition while Tier 3 is described as bootstrapped/self-funded and under US$1M raised. Treat this as a clarification item, not assumed eligibility. It also requires an incorporated company within 10 years, an active product, publicly accessible website, public LinkedIn/X/GitHub presence, first-time applicant and a business email matching the domain. https://www.cloudflare.com/startups/
- **AWS Activate Founders:** up to US$5,000 (starting at US$1,000); pre-Series B, founded within 10 years, paid-tier AWS account and new to credits/requesting more than previously received. Credits are not cash. https://aws.amazon.com/it/startups/credits/
- **Google Cloud Start:** US$2,000 for 12 months; requires a working MVP, clear business model, plans to seek qualifying venture funding, company founded within 24 months and no prior Google Cloud credits beyond free trial. https://cloud.google.com/startup/pre-funded
- **Microsoft for Startups:** US$200 initial Azure credits and up to US$150,000 over time based on verified progress, service adoption and sustained usage; not cash. https://learn.microsoft.com/en-us/startups/benefits
- **Railway:** current docs list Free at US$0 with US$1 monthly resource allowance, Hobby at US$5/month with US$5 usage included, and Pro at US$20/month with US$20 included; excess usage can be billed. Actual NotsipBook account plan/bill was not accessible in this non-interactive run. https://docs.railway.com/pricing/plans
- **Cloudflare R2:** standard storage free tier is 10 GB-month, 1M Class A and 10M Class B operations monthly, with no internet-egress charge. This is a possible future media-storage option only after media inventory, access controls, backup/restore and end-to-end tests; no migration approved or performed. https://developers.cloudflare.com/r2/pricing/
- **Decision:** retain current Vercel/Railway architecture. No credit application, paid upgrade, provider migration or spending occurred.

### Provider / release status — 2026-10-24
- **Vercel new project:** project ID prj_1Wnhts9DBP1p6B3w0Z9AKTKXKu8r under [founder account email redacted] reports live=false. Latest project deployment dpl_AfJ14rDN7r7MvdbpbAhWwoqHC4Ft is CANCELED (preview target null); most recent READY deployment dpl_AkUrdDXMLKrLWebnMBAo3dWQmtym is also preview-only, on commit ebd09b9d16e5325cbc043e7bb4221c18a33baa30. Production-target deployment remains older commit bf01c86cc91a7132b5232d2c63c824d7be6bb273.
- New-project domain inventory contains notsipbook-ten.vercel.app only; canonical notsipbook.vercel.app is absent. A fresh read of the old project was blocked by a Vercel 403 scope/reauthorization requirement, so the old-project mapping could not be independently rechecked this run; last verified master-status evidence says the canonical alias remained on the old project.
- The latest operational audit is recorded in PR #30: https://github.com/notsip9/NotsipBook/pull/30. It reports anonymous session responses still exposed TURN authentication fields on 2026-10-24. No credential values were retained. Keep public promotion, production promotion and canonical-domain cutover on HOLD until the actual serving origin returns no TURN username/credential fields to anonymous sessions and authenticated two-device calling passes. The latest source commit message claims a mitigation, but its Vercel deployment was canceled and the READY build is preview-only; source code/CI is not proof of live remediation.
- Railway inventory and health tools requested interactive input and were unavailable in this scheduled non-interactive run. Railway health is unconfirmed, not assumed healthy.
- Connected publishing check: vidIQ account [founder account email redacted] has no authorized YouTube channels; Instagram connected-account list is empty; no Facebook publishing connector is available. Nothing was published or scheduled.

### Growth Desk actions and guardrails
- Use the existing draft PR #29 for research/outreach/campaign materials and keep it unmerged pending review: https://github.com/notsip9/NotsipBook/pull/29
- Prepare the timbuktoo fact pack only from verified founder/team/company information; do not claim submission until the form confirms success.
- Partner/investor/ambassador materials remain drafts. No outreach, application submission, candidate contact, hiring, offer, payment, ad spend, domain change, production change or public publication occurred.

## Product accessibility follow-up — 2026-10-24

- Public `/welcome` and `/login` returned HTTP 200, but both HTML documents declare `maximum-scale=1, user-scalable=no`. This prevents mobile browser zoom and is an accessibility concern. Tracked in [issue #31](https://github.com/notsip9/NotsipBook/issues/31); prioritize after the active security incident and critical workflow verification. No UI code was changed in this run.


## Daily health audit — 2026-10-25 08:12 UTC

### Fresh Vercel and HTTP evidence
- New Vercel project prj_1Wnhts9DBP1p6B3w0Z9AKTKXKu8r still reports live: false. Its latest metadata deployment dpl_AfJ14rDN7r7MvdbpbAhWwoqHC4Ft is CANCELED on commit ebd09b9d16e5325cbc043e7bb4221c18a33baa30; the latest successful preview dpl_AkUrdDXMLKrLWebnMBAo3dWQmtym is READY on the same commit with target: null.
- notsipbook-ten.vercel.app is still assigned to dpl_5SYUrefvNJbXCsPeQnsh54K2UvCm, the older production-target deployment on bf01c86cc91a7132b5232d2c63c824d7be6bb273. The new project's domain list contains only notsipbook-ten.vercel.app; the canonical notsipbook.vercel.app is absent.
- Fresh authenticated Vercel fetches returned HTTP 200 for preview /welcome, /login, /manifest.webmanifest, /api/v1/platform/runtime, and /api/health; the temporary hostname /api/health also returned HTTP 200. The canonical hostname /welcome and /api/health returned HTTP 200 through the old project's account scope. Health payload reports API notsipbook-api status ok, database ready, Redis ready (probe SET), and TURN configured. This is proxy-level reachability, not proof of the active Railway revision or end-to-end functionality.
- CRITICAL: anonymous GET /api/v1/auth/session returned HTTP 200 with authenticated: false on the preview, temporary hostname, and canonical hostname. Each response had six ICE-server entries; five included authentication field names (username and credential), with credentialType also present. No values were retained. Main's backend/src/lib/webrtc.ts contains the intended anonymous sanitization (if no userId, return URLs only), so the serving API path has not adopted the fix or the proxy is reaching a different backend; the precise cause is unconfirmed.
- Vercel grouped runtime errors returned no clusters in the last 24 hours. A 30-minute error/warning/fatal log query returned no records; a one-hour query failed because the Hobby retention window was not available. This is not evidence that all routes are error-free.

### Railway, reliability, and storage limitations
- Current Railway inventory, deployment history, runtime/HTTP logs, request counts, 5xx rate, latency percentiles, and media-volume inspection could not be fetched: Railway tools returned User input required in this non-interactive run. The two Desktop Commander devices are offline (last seen 34 hours and 713 hours ago). No fresh Railway service state or active API commit is claimed.
- The historical 2026-10-13 baseline 169/6,909 5xx and missing reel-media ENOENT remain unresolved at the data-integrity level. No read-only volume inventory or recovery evidence was obtained; do not infer recovery from absent recent logs/traffic.
- Posts, reels, upload/playback, voice-message persistence/playback, and real two-device calls were not tested end to end in this run. No customer-support inbox was connected. No production data, media rows, files, volumes, runtime variables, deployments, credentials, or domain assignments were changed.

### Release decision and next action
- HOLD. Keep issue #26 open. Do not promote the preview, reassign notsipbook.vercel.app, or retire the old project while anonymous session responses expose TURN authentication fields and Railway/source/volume state cannot be inspected.
- Restore non-interactive authorized Railway access; inspect the API service source/commit and proxy origin, then deploy the already-audited main fix only with a verified rollback path. Re-test anonymous session sanitization and authenticated calling before proceeding to the critical workflow suite.
- Production dependency-audit evidence exists for candidate CI run 39926363699, but the new Vercel production target still points to the older frontend deployment. The release gate is not cleared.
- Mobile /welcome and /login still emit maximum-scale=1, user-scalable=no; keep accessibility issue #31 queued behind the urgent security and critical workflow blockers.
- This is a point-in-time check; no continuous or ten-minute monitoring was verified.

## Growth Desk refresh — 2026-10-25

### Current opportunity checks (official sources rechecked 25 October)
- **UNDP timbuktoo HealthTech LaunchPad remains the highest-priority application route.** Applications are rolling; Cohort 2 is planned for December 2026 and exact dates remain unannounced. Eligibility includes an Africa-based/targeting HealthTech startup, working prototype/MVP, committed founding team, defined healthcare challenge and scalability. Programme support is incubation, mentorship, network and investment-readiness—not a guaranteed cash grant or investment. The call does not state an application fee; confirm any travel/participation costs. Official call: https://www.undp.org/rwanda/blog/call-applications-pan-african-timbuktoo-launchpad-healthtech-startups
- **Villgro MORE HEALTH for Africa Cohort 3 remains listed as an open call** in its official index, but its cohort page shows no closing date and advertises demanding thresholds: roughly US$300k annual revenue, reach of 100,000 people, dedicated team and a US$1M+ fundraising plan. Treat as low fit unless every threshold is evidenced. https://villgroafrica.org/funding_calls/more-health-for-africa-program-mhfa-cohort-3/
- **coElevate / SFH Access Catalytic Fund** lists a 31 October 2026 deadline (West Africa Time), but the published geography and sector scope is West Africa and WASH/pharmaceutical R&D, with limited adjacent areas. Not a fit for this Rwanda-based professional medical-community platform. Do not prioritize.
- **Closed routes:** WHO AFRO/TDR 2026–27 Impact Grants closed 15 September 2026; Google for Startups Accelerator: Africa closed 18 March 2026. Do not present these as open.
- **Investor fit:** Seedstars Africa Ventures explicitly looks for post-revenue companies with demonstrated growth; Launch Africa Ventures prefers commercial pilots and substantial recurring revenue. Keep both on a later-stage watchlist until evidence exists. https://www.seedstars.com/funds/africa-ventures/ and https://www.launchafrica.vc/faqs/

### Updated official cloud-credit / hosting terms
- **Cloudflare for Startups:** current page advertises US$10k Tier 3 credits for bootstrapped/self-funded startups under US$1M raised. The same page's general qualification list includes a “funded within the last 12 months” condition, so eligibility is ambiguous and should be clarified before applying. It also requires incorporation within 10 years, an active product, a public website/social presence, first-time application and a matching business-domain email. Credits expire after one year; a valid payment method is required and overages may be billed. https://www.cloudflare.com/startups/
- **AWS Activate:** Founders tier starts at US$1k and selected applicants may receive up to US$5k; Portfolio tier advertises up to US$200k with an Activate Provider Org ID. Eligibility includes pre-Series B, founded within 10 years, paid-tier AWS account and credit-history conditions. Credits are not cash. https://aws.amazon.com/it/startups/credits/
- **Google Cloud Start:** US$2k for 12 months; requires a digital-native startup with working MVP, clear business model, plans to seek qualifying venture funding soon, founded within 24 months and no prior Google Cloud credits beyond free trial. Approval is discretionary. https://cloud.google.com/startup/pre-funded
- **Microsoft for Startups:** up to US$200 initially, with higher credits up to US$150k unlocked over time through business verification, active workloads and sustained usage. Do not add unnecessary Azure spend to chase credits. https://learn.microsoft.com/en-us/startups/microsoft-for-startups/getting-started-mfs
- **Vercel for Startups:** up to US$30k flexible commitment for one year, but requires approved startup-partner affiliation and proof, Series A or earlier, a company website and matching email, a valid payment method, and eligibility within 12 months of the latest funding round. Overage/expiry billing risk remains. https://vercel.com/startups/credits
- **Railway pricing:** current public docs list Free at US$0/month with US$1 of resource allowance, Hobby US$5/month with US$5 usage included, and Pro US$20/month with US$20 included; usage beyond included amounts is billed. The current NotsipBook account plan and invoice remain unverified. https://docs.railway.com/pricing
- **Decision:** retain the existing Vercel/Railway architecture. No credits applied for, no provider migration, plan change or spending occurred.

### Provider state verified on 2026-10-25
- **New Vercel project** `notsipbook`, ID `prj_1Wnhts9DBP1p6B3w0Z9AKTKXKu8r`, under `[founder account email redacted]`, reports `live=false`. Latest deployment `dpl_AfJ14rDN7r7MvdbpbAhWwoqHC4Ft` is CANCELED with no production target. Latest READY deployment `dpl_AkUrdDXMLKrLWebnMBAo3dWQmtym` is preview-only (`target=null`) on commit `ebd09b9d16e5325cbc043e7bb4221c18a33baa30`. Production-target deployment remains on older commit `bf01c86cc91a7132b5232d2c63c824d7be6bb273`.
- New project domain inventory contains only `notsipbook-ten.vercel.app`; canonical `notsipbook.vercel.app` is absent. Read-only inspection of the old Vercel account now confirms the canonical domain is still attached to old project `prj_fzh2A7ryiLpZEBShMoUXfV7eOWZq`. Do not move it until the security and workflow gates pass.
- GitHub issue #26 remains open as of 2026-10-25. Its latest documented live reproduction (23 October) found anonymous `/api/v1/auth/session` returning TURN authentication fields in ICE-server entries; values were not retained. This run did not repeat the raw endpoint request, and therefore does not claim the exposure is fixed or freshly reproduced. Keep production promotion and canonical-domain cutover on HOLD until the actual serving origin is verified clean and authenticated two-device calling passes. Passing source CI is not proof of live remediation. Issue: https://github.com/notsip9/NotsipBook/issues/26
- **Railway** project/service/health/log/metrics calls still require interactive input in this scheduled environment. Current Railway health is unconfirmed; last successful inventory is historical only.
- **Publishing accounts:** vidIQ is authenticated as `[founder account email redacted]` but returns zero connected YouTube channels. Instagram connected-account list is empty. An Instagram publishing tool exists but cannot be used without an authorized account and exact founder approval; no Facebook publishing connector is available. Nothing was published or scheduled.
- PR #29 remains an open draft for review and now carries this dated status/research refresh. PR #30 remains the separate operational audit. No production code or configuration was changed.

### Next actions
1. Resolve and verify issue #26 against the actual serving origin; do not promote the preview.
2. Restore non-interactive Railway read access and inspect current health, logs and media integrity.
3. Prepare the timbuktoo fact pack from verified founder/team/company details; no submission claim until the form confirms success.
4. Keep outreach, ambassador recruitment and public social content as drafts until founder approval and connected accounts are available.

No applications were submitted; no investor, institution or candidate was contacted; no message was sent; no post was published; no agents were hired; no offers, payments, ad spend, domain changes or production infrastructure changes occurred.


## Weekly operations review — 2026-10-26 07:46 UTC

### Critical release/security gate — HOLD
- Fresh unauthenticated GETs to `/api/v1/auth/session` on the current Vercel preview hostname, the new project's production-target hostname, and canonical `notsipbook.vercel.app` each returned HTTP 200 with `authenticated: false`. Each response contained six ICE-server entries; five included the field names `username` and `credential`, and one included `credentialType`. Credential values were not copied or logged.
- The current `main` source in `backend/src/lib/webrtc.ts` contains anonymous-session sanitization that should return ICE URLs only, but the live response still includes authentication fields. The exact serving API deployment/proxy origin is not yet confirmed. Treat this as an active response-exposure incident; the root cause remains unconfirmed.
- This is distinct from rotating TURN credentials. Do not repeat credential rotation as the sole remediation. Identify the actual serving API origin/revision, ensure anonymous responses contain only URLs, and then verify authenticated call setup before release.
- GitHub issue #26 remains open. Do not promote the preview, reassign `notsipbook.vercel.app`, or retire the old project until the live response is sanitized and the critical authenticated workflows pass.

### Vercel, health probes, and build state
- Vercel team `notsipbook` remains on Hobby; the new project reports `live=false`.
- Latest deployment metadata `dpl_AfJ14rDN7r7MvdbpbAhWwoqHC4Ft` is CANCELED on commit `ebd09b9d16e5325cbc043e7bb4221c18a33baa30`. Latest successful preview `dpl_AkUrdDXMLKrLWebnMBAo3dWQmtym` is READY on that commit with no production target. The latest production-target deployment remains `dpl_5SYUrefvNJbXCsPeQnsh54K2UvCm` on older commit `bf01c86cc91a7132b5232d2c63c824d7be6bb273`.
- New project domains still contain only `notsipbook-ten.vercel.app`. The successful preview alias is `notsipbook-git-main-notsipbook.vercel.app`; `notsipbook-ten.vercel.app` remains assigned to the older production-target deployment. A fresh old-account read confirms canonical `notsipbook.vercel.app` is still attached to old project `prj_fzh2A7ryiLpZEBShMoUXfV7eOWZq`.
- Fresh GET probes to `/api/health` on the preview, production-target hostname, and canonical hostname returned HTTP 200 with API status `ok`, database `ready`, Redis `ready`, and TURN configured. These probes establish reachability only, not source revision or critical workflow health.
- Vercel's grouped runtime-error view returned no clusters in the selected last-24-hour window. This is not proof of zero errors across all routes or workflows.
- `package.json` pins pnpm 11.9.0 while `vercel.json` still pins pnpm 9.14.4. PR #28 proposes only the pin alignment; CI run #151 passed on its head `5fef518177d57bb26c9e20d7cb55cb6244f61dde`, but the PR remains a draft/unmerged. Keep the production target unchanged while the security release gate is open.
- GitHub's combined-status endpoint returned no status records for current main commit `0b2c938cf1c99376a44886471776353c7e569a49`; that empty response is not a failing CI result. Production dependency-audit, migration, unit-test, source-validation and build evidence remains tied to candidate CI run `39926363699`, not to a live production deployment.

### Railway, media, backup, cost, and support limits
- Railway project/environment status, deployments, logs, metrics, and volume inventory again returned `User input required` in this non-interactive run. No current Railway revision or current metrics are claimed. The public API health probe is positive, but it does not identify which Railway commit is serving requests.
- Historical media baseline remains 3 failures among 14 upload requests in the prior 7-day sample, p95 1.804 seconds, and an unresolved missing reel-media object from 13 October. No fresh upload timing or end-to-end media recovery test was possible. User-reported slow larger-video uploads remain open.
- Authentication/login, post/reel publishing, media upload/playback, voice-message persistence/playback, messaging reconnects, and real two-device calls were not tested end to end in this run.
- Repository backup scripts exist, but no provider evidence of scheduled backups or a successful restore test was obtained. Vercel billing lookup returned `costs_not_found`; Railway billing/volume utilization could not be inspected. Actual spend and storage usage remain unknown.
- Live `/welcome` and `/login` HTML still declares `maximum-scale=1, user-scalable=no`, preventing user zoom. Track under issue #31 after the active security and workflow gates.
- No support inbox/CRM/email connector was available to inspect customer complaints. vidIQ is authenticated as `[founder account email redacted]`, with zero connected YouTube channels and zero connected Instagram accounts; no Facebook publishing connector is available.

### Funding/content refresh and next actions
- MIT Solve 2027 Global Health Challenge is accepting submissions until 6 November 2026 at 12:00 EST (19:00 Kigali). Review the fit only if a defensible healthcare-workforce use case, implementation plan, and evidence can be supplied. Hult Prize registration is available for teams of 2–4 currently enrolled degree-seeking students, with all members meeting the age requirement by 28 February 2027; verify the final submission deadline in the portal.
- timbuktoo HealthTech LaunchPad applications remain rolling for Cohort 2 planned for December 2026. Its current call does not guarantee a cash grant or investment. Other opportunities and drafts are in `docs/GROWTH_DESK_RESEARCH_2026-10-23.md`.
- Next actions, in order: (1) restore authorized non-interactive Railway read access; (2) identify the serving API origin/revision and remove anonymous ICE authentication fields without exposing or repeating credentials; (3) repeat the sanitized anonymous response check and verify authenticated two-device calls; (4) run disposable-account login/session and critical media/messaging workflows; (5) verify backups/restore and actual cost/volume use; (6) only then promote a tested production deployment and consider canonical-domain reassignment; (7) address mobile zoom/accessibility; (8) review the 6 November MIT Solve deadline only if the required evidence and founder facts are ready.
- No production code, runtime variables, credentials, data, media, volumes, deployment targets, domains, billing plans, or account connections were changed. No applications or messages were submitted/sent, no content was published, and no agent was hired. This is a point-in-time review, not continuous monitoring.


## Growth desk and provider verification — 2026-10-26 09:24 UTC

### Official opportunity review
- **MIT Solve 2027 Global Health Challenge:** currently accepting solutions; official deadline is 6 November 2026 at 12:00 EST (19:00 Kigali). Prototype-stage solutions are eligible. The challenge emphasizes equitable care, continuity of care and support for frontline health workers. Selected Solver teams receive a US$10,000 grant; the official page says selected Global Health Solver teams are guaranteed at least US$25,000 through additional prize funding. NotsipBook's fit is conditional: frame only a specific, evidence-backed workforce collaboration/learning use case and do not claim clinical outcomes, institutional adoption or traction. No application was submitted. https://solve.mit.edu/index.php/challenges/2027-global-health-challenge
- **UNDP timbuktoo HealthTech LaunchPad:** rolling applications; Cohort 2 planned for December 2026, exact dates unannounced. Incubation/mentorship and investment-readiness support; no direct cash award is promised. Application not submitted. https://www.undp.org/rwanda/blog/call-applications-pan-african-timbukkoo-launchpad-healthtech-startups
- **Villgro MORE HEALTH for Africa Cohort 3:** still listed under Open Calls; no closing date displayed. Grants up to €80,000, but published scale criteria include about US$300,000 annual revenue, reach of 100,000 people, a dedicated team and a plan to raise US$1M+ next year. Do not treat as eligible without evidence. https://villgroafrica.org/funding_calls/more-health-for-africa-program-mhfa-cohort-3/
- **HealthTech Hub Africa:** current site invites startups to join its network/next annual cohorts and lists growth-startup criteria including African registration/founders, a priority theme and measurable health benefits with impact monitoring. No current cohort deadline or direct cash grant was verified. Potential future cohort/partner discovery only. https://thehealthtech.org/the-accelerator/
- **Africa Health Ventures:** official site describes a pan-African seed-stage health fund and has an expression-of-interest form for early-stage healthcare ventures; it emphasizes scale rather than pilots. No public ticket size or deadline was verified. Watchlist only; no submission/contact. https://africahealthventures.com/ ; https://form.jotform.com/232411567805556
- **NHIC:** the Ministry of Health's innovation intake is available, but no grant amount or deadline is published on the intake page. Submission is not a funded-pilot guarantee. https://nhic.moh.gov.rw/datasets
- **Cloud/hosting:** AWS Activate Founders advertises up to US$5,000 (starting at US$1,000); Google Cloud Start US$2,000 for 12 months; Microsoft for Startups up to US$200 initially and up to US$150,000 over time based on eligibility/progress; Cloudflare Tier 3 advertises US$10,000 but general and Tier 3 eligibility wording needs clarification. Railway lists Free with US$1 monthly resource allowance, Hobby US$5/month with US$5 included, and Pro US$20/month with US$20 included. No credits applied for, plan changed, migration or spending occurred.

### Fresh Vercel and repository evidence
- New Vercel account ([founder account email redacted]), project notsipbook: newest deployment dpl_AfJ14rDN7r7MvdbpbAhWwoqHC4Ft is **CANCELED**; the newest READY deployment dpl_AkUrdDXMLKrLWebnMBAo3dWQmtym is **preview-only** (target: null) on commit ebd09b9d16e5325cbc043e7bb4221c18a33baa30. The latest production-target deployment remains dpl_5SYUrefvNJbXCsPeQnsh54K2UvCm on older commit bf01c86cc91a7132b5232d2c63c824d7be6bb273.
- The new project's domain list contains only notsipbook-ten.vercel.app. A fresh read of the old account confirms notsipbook.vercel.app is still verified on old project prj_fzh2A7ryiLpZEBShMoUXfV7eOWZq. No alias or project was changed.
- GitHub issue #26 remains open. Its last documented live reproduction (23 October) found TURN authentication fields in anonymous session responses. This run did **not** repeat the raw endpoint request; do not claim the issue is freshly reproduced or fixed. The merged source fix and passing candidate CI do not prove the active backend is sanitized. The combined-status tool returned no status records for ebd09b9 in this check; issue #26 records CI run 39926363699 passing on candidate 1ddec221b0f384070879ac66ef708b57d0882af6.
- Railway project discovery returned “User input required” in the non-interactive run. Current API/PostgreSQL/Redis health, deployment source, logs, request metrics and media integrity remain unconfirmed.
- Connected publishing check: vidIQ account [founder account email redacted], zero authorized YouTube channels; Instagram connected-account list empty; no Facebook publishing connector available. Nothing was published or scheduled.

### Release and growth decision
- **Release HOLD:** do not promote the preview, move the canonical domain or retire the old project until a safe fresh check proves anonymous session responses contain no TURN authentication fields, authenticated two-device calling passes, critical login/post/media/voice workflows pass, and media storage integrity is assessed read-only.
- **Growth priority:** assess MIT Solve fit immediately, then prepare the timbuktoo fact pack using verified founder/team/company information. Keep institutional/investor outreach, ambassador recruitment and social posts draft-only until founder approval and verified contact/publishing routes.
- No applications submitted, external messages sent, investors/institutions/candidates contacted, agents hired, offers made, payments initiated, ads purchased, content published, or production infrastructure changed.


## Growth Desk and live release audit — 2026-10-27 12:16 Kigali

### Official opportunities rechecked
- **MIT Solve 2027 Global Health Challenge:** accepting solutions; deadline **6 November 2026 at 12:00 EST / 19:00 Kigali**. Prototype-stage solutions are eligible for consideration. The official page says all selected Solver teams receive a US$10,000 Solve grant and selected Global Health teams are guaranteed at least US$25,000 through the Collegium Prize; do not add these amounts together without clarifying the award structure. No application fee is stated on the page. NotsipBook fit is conditional on a specific, evidence-grounded frontline-workforce/continuity-of-care use case and a credible evaluation plan. https://solve.mit.edu/index.php/challenges/2027-global-health-challenge
- **timbuktoo HealthTech LaunchPad:** official UNDP call remains rolling for the December 2026 cohort onward; exact dates are unannounced. It offers incubation, mentorship and investment-readiness support, not guaranteed grant/investment. Travel for in-person activities is not automatically covered. https://www.undp.org/rwanda/blog/call-applications-pan-african-timbukkoo-launchpad-healthtech-startups
- **Villgro MORE HEALTH for Africa Cohort 3:** remains on Villgro's official open-call index, but no closing date is displayed on the cohort page; the published revenue/reach/team/fundraising thresholds make it low fit unless all can be evidenced. https://villgroafrica.org/funding_calls/more-health-for-africa-program-mhfa-cohort-3/
- **Cloud credits:** Cloudflare currently advertises US$10,000 Tier 3 credits for bootstrapped/self-funded startups under US$1M raised; AWS Activate Founders advertises up to US$5,000, Google Cloud Start US$2,000 for 12 months, and Microsoft for Startups US$200 initial credits with larger benefits unlocked based on verified progress and usage. These are credits, not cash grants; billing/expiry and eligibility conditions apply. https://www.cloudflare.com/startups/ ; https://aws.amazon.com/it/startups/credits/ ; https://cloud.google.com/startup/pre-funded ; https://learn.microsoft.com/en-us/startups/microsoft-for-startups/application
- **Investor fit:** Africa Health Ventures invests in seed-stage African-market healthcare ventures and emphasizes scale rather than pilots; Seedstars Africa Ventures prefers post-revenue companies with demonstrated growth; Launch Africa prefers substantial recurring revenue and commercial evidence. Keep all investor routes as a watchlist until NotsipBook has evidence it can accurately present. https://africahealthventures.com/ ; https://www.seedstars.com/funds/africa-ventures/ ; https://www.launchafrica.vc/faqs/
- **Rwanda discovery routes:** NHIC's official site offers health-innovation submission; RHIA, RMA, UGHE, King Faisal Hospital Rwanda and Partners In Health/Inshuti Mu Buzima remain possible exploratory routes only, not confirmed partners or pilots. Use synthetic data and obtain institutional permission before demonstrations or staff recruitment. https://nhic.moh.gov.rw/ ; https://rhia.rw/ ; https://rma.rw/contact

### Fresh provider and publishing checks
- **Vercel project:** new project remains `live: false`. Latest deployment is CANCELED; latest READY deployment is preview-only on commit `ebd09b9d16e5325cbc043e7bb4221c18a33baa30`. Production-target deployment remains older commit `bf01c86cc91a7132b5232d2c63c824d7be6bb273`. Canonical domain is not attached to the new project's domain list.
- **Live security finding:** at 2026-10-27 12:16 Kigali, a fresh anonymous GET to `https://notsipbook.vercel.app/api/v1/auth/session` returned HTTP 200 and `authenticated:false`; six ICE-server entries were returned, five containing `username` and `credential` fields and one containing `credentialType`. The preview endpoint and temporary hostname also showed authentication fields. **No values are stored in this document.** This is a fresh confirmation that server/proxy output remains unsafe, despite sanitized source code and passing candidate CI. This is distinct from any prior credential rotation: fields still exposed by an anonymous response must be treated as exposed.
- The preview `/api/health` returned HTTP 200 with API, database and Redis reported ready. Vercel's 24-hour grouped runtime-error query returned no clusters; this does not override the direct security reproduction.
- Railway project/service/log/metrics tools still require interactive input in this automation. Current Railway deployment identity, recent error rates and media-byte integrity remain unconfirmed.
- vidIQ check: authenticated account `[founder account email redacted]`, zero connected YouTube channels; Instagram connected-account list empty; no Facebook publishing connector available. Nothing was published or scheduled.

### Release decision and next steps
- **HOLD** production promotion, canonical-domain cutover, old-project deletion and public marketing until the actual serving backend/proxy is identified and sanitized, a fresh anonymous response contains ICE URLs only, affected active TURN credentials are revoked/rotated after sanitization, authenticated two-device calls pass, and critical login/post/media/voice workflows pass.
- Re-establish authorized, non-interactive Railway access; inspect the API source/commit and proxy origin without printing environment values; preserve media/database/volumes.
- Assess MIT Solve eligibility immediately against verified facts before the 6 November deadline; do not submit unsupported traction, clinical outcomes, regulatory/compliance or partnership claims.
- No application, external contact, post, payment, ad spend, domain change, credential change, production deployment or production-data mutation occurred in this run.


## Growth desk audit — 2026-10-28 10:07 UTC (official-source refresh and provider metadata)

### Funding and accelerator decisions
- **MIT Solve 2027 Global Health Challenge — priority, deadline 2026-11-06 12:00 EST / 19:00 Kigali (UTC+2).** Official page remains “Accepting Solutions.” The global challenge accepts Prototype, Pilot, Growth, and Scale; Concept-stage ideas are not reviewed in this challenge. A working product without consistent public availability may fit “Prototype” if that accurately describes its actual stage. The challenge focuses on continuity of care, support for frontline health workers, and reducing access/administrative barriers. Selected Global Challenge Solver teams receive a US$10,000 grant; the 2027 Global Health Challenge states that each selected Health team is guaranteed at least US$25,000 through additional Collegium prize funding. Do not add these figures together or imply any award is guaranteed to applicants. The official page mentions a >US$1M prize pool and nine-month support; it does not state an application fee. Source: https://solve.mit.edu/index.php/challenges/2027-global-health-challenge
- **timbuktoo HealthTech LaunchPad — apply-ready, rolling.** Official UNDP Rwanda page says applications received now are considered for Cohort 2 (December 2026); exact cohort dates are unannounced. Eligibility: Africa-based or Africa-targeting health-tech, MVP/prototype, committed founding team, clear healthcare challenge, scalability. Benefits are incubation, mentors, ecosystem and investment-readiness support; no cash grant/investment is guaranteed. Travel for in-person events is not automatically covered. Source: https://www.undp.org/rwanda/blog/call-applications-pan-african-timbuktoo-launchpad-healthtech-startups
- **Villgro Africa MORE HEALTH for Africa Cohort 3 — low fit unless thresholds are provable.** Official open-call index lists it as open; the cohort page displays no closing date and states substantial revenue/reach/team/fundraising requirements. Do not apply based on assumptions. Sources: https://villgroafrica.org/news-events/funding-calls/ and https://villgroafrica.org/funding_calls/more-health-for-africa-program-mhfa-cohort-3/
- **coElevate Fund 2 Cycle 2 — deadline 2026-10-31, but not a fit.** Official page limits the current active WASH & Pharma R&D cycle to registered West African ventures. Rwanda location and NotsipBook's general professional-network scope do not match the stated geographic/sector scope. Source: https://coelevate.sfhaccess.com/
- **Not current:** WHO AFRO/TDR 2026–27 Impact Grants closed 2026-09-15; Google for Startups Accelerator: Africa 2026 closed 2026-03-18. Keep them off the “open now” list. Sources: https://www.afro.who.int/call-for-applications-joint-who-afro-tdr-impact-grants-2026-2027 and https://startup.google.com/programs/accelerator/africa/

### Cloud credits and cost caveats
- **Cloudflare for Startups:** current official page advertises up to US$350,000 total program credits; Tier 3 is US$10,000 with no minimum funding, but the overall eligibility checklist also requires a for-profit business, publicly accessible website, public social presence, incorporation within 10 years, funding within the last 12 months, and no previous approval. Resolve how the “bootstrapped/self-funded” Tier 3 criteria interact with the general funding requirement before applying. Public launch is currently blocked by the production security gate, so do not treat this as immediately eligible. Source: https://www.cloudflare.com/startups/
- **AWS Activate:** Founders tier starts at US$1,000 and selected self-funded applicants may qualify for up to US$5,000; Portfolio tier up to US$200,000 requires an Activate Provider Org ID. Requires an AWS account on a paid-tier plan. Source: https://aws.amazon.com/it/startups/credits/
- **Google Cloud Start:** US$2,000 for 12 months; requires a working MVP, clear business model, startup founded within 24 months, no Google Cloud credits beyond free trial, and plans to seek venture funding. Confirm founding date and previous credits. Source: https://cloud.google.com/startup/pre-funded
- **Microsoft for Startups:** US$200 starter credits without investor referral; up to US$150,000 may be available through the investor-network path. B2B startup, MVP/product-readiness, privately held status and supported region apply. Payment information is required and billing can begin when credits expire or are exhausted; set spend controls before use. Source: https://learn.microsoft.com/en-us/startups/microsoft-for-startups/application
- **Vercel for Startups:** up to US$30,000 flexible commitment for eligible startups; requires approved-partner affiliation and proof, domain-matched business email, first-time credit status, and funding/timing criteria. A payment method is required. Source: https://vercel.com/startups/credits
- **Railway:** official pricing is Free US$0 with US$1 resource allowance for experimentation, Hobby US$5/month with US$5 included resource usage, and Pro US$20/month with US$20 included usage; overages apply. Do not migrate or upgrade before obtaining a reliable cost baseline. Source: https://docs.railway.com/pricing

### Investor and Rwanda pilot fit
- **Africa Health Ventures:** seed-stage Africa-focused healthcare investor, explicitly prioritizes scalable businesses rather than pilots. Potential later-stage discovery route once NotsipBook has substantiated demand and a scalable commercial model; no public standard cheque size/deadline confirmed. https://africahealthventures.com/
- **Seedstars Africa Ventures:** publishes US$250k–US$2m initial investments and prefers post-revenue companies with demonstrated growth; defer without revenue/growth evidence. https://www.seedstars.com/funds/africa-ventures/
- **Launch Africa Ventures:** official FAQ prefers at least US$25k net MRR and 10%+ month-over-month growth, and usually does not invest pre-revenue unless IP is transformational; defer pending commercial evidence. https://www.launchafrica.vc/faqs/
- **Rwanda discovery only:** NHIC site offers visit and dataset-access routes, not a confirmed startup pilot grant; RHIA and RMA are professional discovery routes. UGHE, King Faisal Hospital Rwanda, and Partners In Health/Inshuti Mu Buzima remain uncontacted exploratory prospects only. Sources: https://nhic.moh.gov.rw/ ; https://rhia.rw/ ; https://rma.rw/contact
- The report's nonbinding investor/partner drafts, ambassador recruitment brief/questions, and organic YouTube/Instagram/Facebook captions/scripts remain draft materials. No external contact or publication.

### Current account and release state
- **Publishing:** vidIQ authenticated as `[founder account email redacted]`; zero YouTube channels connected; Instagram account list empty; no Facebook publishing connector available. Nothing published or scheduled.
- **Vercel metadata checked 2026-10-28 ~10:07 UTC:** new project `prj_1Wnhts9DBP1p6B3w0Z9AKTKXKu8r` still reports `live:false`; latest deployment `dpl_AfJ14rDN7r7MvdbpbAhWwoqHC4Ft` is CANCELED; READY deployment `dpl_AkUrdDXMLKrLWebnMBAo3dWQmtym` is preview-only on `ebd09b9d16e5325cbc043e7bb4221c18a33baa30`; production target `dpl_5SYUrefvNJbXCsPeQnsh54K2UvCm` remains on `bf01c86cc91a7132b5232d2c63c824d7be6bb273`. New-project domain inventory contains `notsipbook-ten.vercel.app`, not the canonical domain. Old-project metadata still lists `notsipbook.vercel.app`.
- Vercel's 24-hour grouped runtime-error query returned no clusters. GitHub combined-status queries for the inspected main commit and growth-PR head returned no status records; do not claim those commits have passing checks based on those queries.
- **Security gate remains open:** latest direct anonymous endpoint evidence recorded in this file and issue #26 is from 2026-10-28 07:42 UTC: `/api/v1/auth/session` returned HTTP 200 with `authenticated:false` and ICE-server authentication fields. This automation run did not repeat the raw endpoint request; treat the recorded exposure as unresolved. Issue #26 remains open.
- Railway project discovery still returned “User input required” in the non-interactive runtime. Current Railway service health, recent HTTP metrics/logs and media-volume integrity remain unconfirmed; the historic missing reel-media `ENOENT` remains unresolved.
- **HOLD:** do not promote preview, change canonical alias, delete the old project, or launch public marketing until the actual serving backend/proxy is sanitized, a fresh anonymous response contains ICE URLs only, exposed TURN material is revoked/rotated after sanitization, authenticated two-device calls and critical login/post/media/voice flows pass, and media integrity is assessed read-only.
- No application, external message, post, payment, ad spend, domain change, credential change, production deployment, or production-data mutation occurred in this run.


## Growth Desk refresh — 2026-10-29 (UTC ~10:06)

### Official opportunities and immediate decision
- MIT Solve 2027 Global Health Challenge is accepting solutions until **6 November 2026, 12:00 EST / 19:00 Kigali time**. Official page accepts prototype-stage solutions. Selected Solver teams receive a US$10,000 grant; selected Global Health teams receive additional Collegium prize funding guaranteeing at least US$25,000. Selection is competitive, travel to US events is part of the stated Solver commitment, and no application fee was identified on the reviewed page. Fit is conditional on a substantiated healthcare-workforce/continuity-of-care problem and evidence of technical feasibility; do not claim adoption, outcomes or partners without proof. https://solve.mit.edu/index.php/challenges/2027-global-health-challenge
- UNDP timbuktoo HealthTech LaunchPad applications are rolling for Cohort 2 planned for December 2026; MVP, committed founding team, defined healthcare problem and scalability required. Support is incubation/mentorship/networking; no grant or investment is guaranteed. https://www.undp.org/rwanda/blog/call-applications-pan-african-timbukkoo-launchpad-healthtech-startups
- Villgro MORE HEALTH for Africa Cohort 3 remains listed as open, with no deadline shown; published scale requirements (approximately US$300,000 annual revenue, reach of 100,000, dedicated team and US$1M+ fundraising plan) make it low priority unless substantiated. https://villgroafrica.org/funding_calls/more-health-for-africa-program-mhfa-cohort-3/
- coElevate's 31 October 2026 call is not a fit: it targets registered West African ventures in WASH/pharmaceutical R&D, with only adjacent exceptions. Do not apply on current facts. https://coelevate.sfhaccess.com/

### Current credit/hosting screen
- Cloudflare for Startups lists up to US$350,000 total across tiers; Tier 3 is US$10,000 for bootstrapped/self-funded companies under US$1M raised. However, the same official page also requires a live public website, public social presence, a business-domain email, first-time application and funding within the last 12 months. Eligibility is therefore unclear for NotsipBook while not publicly launched; do not prioritize or launch prematurely just to qualify. Credits are not cash and post-credit usage can be billed. https://www.cloudflare.com/startups/
- AWS Activate Founders starts at US$1,000; selected eligible self-funded startups can receive up to US$5,000. Paid-tier AWS account and account/funding eligibility apply. https://aws.amazon.com/it/startups/credits/
- Google Cloud Start advertises US$2,000 for 12 months for eligible startups founded within 24 months with a working MVP, clear business model and no prior credits beyond trial. https://cloud.google.com/startup/pre-funded
- Microsoft for Startups advertises up to US$150,000 in Azure credits over time, based on verified progress/usage; not a guaranteed flat award. https://learn.microsoft.com/en-us/startups/benefits
- Vercel for Startups offers up to US$30,000 but requires an approved partner affiliation, proof, a matching company website/email, a qualifying funding stage and a payment method. https://vercel.com/startups/credits
- Railway publishes Free ($1 monthly resource allowance), Hobby ($5/month including $5 usage) and Pro ($20/month including $20 usage), with usage-based charges above included resources. https://docs.railway.com/pricing/plans
- Vercel's official fair-use page says Hobby is non-commercial personal use only; commercial usage requires Pro or Enterprise. Current NotsipBook team plan was not verified, so confirm before commercial launch. https://vercel.com/docs/limits/fair-use-guidelines#commercial-usage
- Decision: retain current architecture; no credit applications, migrations, plan changes or spend.

### Fresh live provider/security check
- Direct Vercel fetches of GET /api/v1/auth/session on both https://notsipbook.vercel.app and https://notsipbook-ten.vercel.app returned HTTP 200 with authenticated=false. Both responses contained six ICE-server entries; five had username and credential fields, and one had credentialType. No values were retained. **Anonymous TURN authentication-field exposure is freshly confirmed on 2026-10-29 and remains a critical release blocker.** This is distinct from any earlier credential rotation; do not expose or copy values into logs or reports.
- GET /api/health returned HTTP 200 on both hostnames with database and Redis reported ready. Health response does not establish that authentication, calls or other workflows work.
- New Vercel project prj_1Wnhts9DBP1p6B3w0Z9AKTKXKu8r still reports live=false. Latest deployment dpl_AfJ14rDN7r7MvdbpbAhWwoqHC4Ft is CANCELED; READY preview dpl_AkUrdDXMLKrLWebnMBAo3dWQmtym is preview-only on commit ebd09b9d16e5325cbc043e7bb4221c18a33baa30. Production-target deployment dpl_5SYUrefvNJbXCsPeQnsh54K2UvCm remains on older commit bf01c86cc91a7132b5232d2c63c824d7be6bb273.
- New project metadata lists default hostnames notsipbook-ten.vercel.app, notsipbook-notsipbook.vercel.app and notsipbook-git-main-notsipbook.vercel.app; the project-domain endpoint returned only notsipbook-ten.vercel.app. Old project prj_fzh2A7ryiLpZEBShMoUXfV7eOWZq still lists verified canonical notsipbook.vercel.app. Reconcile alias metadata before any cutover; no domain changed.
- Vercel grouped runtime-error query returned no clusters in the last 24 hours. This is limited evidence and does not clear the exposure.
- Railway describe-environment/health still requires interactive input in this automation context. Current Railway service health, logs, HTTP metrics and media-volume integrity remain unconfirmed.
- **HOLD:** identify the actual serving API/proxy behind the hardcoded Railway origin; sanitize anonymous responses to ICE URLs only; then revoke/rotate affected TURN material and verify fresh anonymous responses plus authenticated two-device calling. Run login/session, post, media upload/playback and voice smoke tests; inspect media read-only. Do not promote preview, move the canonical domain or delete the old project before release gates pass.

### Publishing and execution
- vidIQ YouTube connection is authenticated as [founder account email redacted], but zero channels are connected. Instagram account list is empty. No Facebook publishing connector is available.
- No content was published or scheduled. No applications, external messages, candidate contacts, hires, offers, payments, ad spend, credential/domain changes, production deployments or production-data mutations occurred.
