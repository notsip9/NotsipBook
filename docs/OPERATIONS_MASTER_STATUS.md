# NotsipBook Operations Master Status

Last updated: 2026-11-06 (latest provider check: 2026-11-06 12:17 Kigali; latest anonymous-session reproduction: 2026-11-06 10:14 Kigali)
Owner's priority: resolve anonymous TURN-credential exposure, clear the production dependency audit, deploy and verify a current-main candidate, and pass authenticated critical workflows. The canonical `https://notsipbook.vercel.app` alias is now verified on the new Vercel project but still maps to an older production deployment. Retire the old project only after safe cutover and founder confirmation. Local hospital installation remains out of scope.

## Source of truth and current verified provider state

- Production source repository: private GitHub repo `notsip9/NotsipBook`, branch `main`.
- New Vercel account: `notsip9@gmail.com`.
- New Vercel project ID: `prj_1Wnhts9DBP1p6B3w0Z9AKTKXKu8r`.
- New Vercel team ID: `team_zA8MHYbMr5dN3WPBtfuIHF7r`.
- Latest successful preview deployment (2026-10-23 09:04 UTC): `dpl_AkUrdDXMLKrLWebnMBAo3dWQmtym`, state `READY`, source commit `ebd09b9d16e5325cbc043e7bb4221c18a33baa30`; target is `null`, so it is not the production deployment. Project metadata points to a later duplicate deployment `dpl_AfJ14rDN7r7MvdbpbAhWwoqHC4Ft` in `CANCELED` state. Production-target deployment remains `dpl_5SYUrefvNJbXCsPeQnsh54K2UvCm` on older commit `bf01c86cc91a7132b5232d2c63c824d7be6bb273`.
- New Vercel project `prj_1Wnhts9DBP1p6B3w0Z9AKTKXKu8r` now has a verified project-domain record for `notsipbook.vercel.app`; the deployment-alias record maps that hostname to production deployment `dpl_5SYUrefvNJbXCsPeQnsh54K2UvCm` on old commit `bf01c86cc91a7132b5232d2c63c824d7be6bb273`. Alias transfer is verified, but the served application revision is still stale.
- New project metadata remains `live:false`; latest deployment pointer `dpl_AfJ14rDN7r7MvdbpbAhWwoqHC4Ft` is `CANCELED`. Latest successful preview `dpl_AkUrdDXMLKrLWebnMBAo3dWQmtym` is `READY` on `ebd09b9d16e5325cbc043e7bb4221c18a33baa30` with `target:null`, so it is not production.
- Old Vercel project `prj_fzh2A7ryiLpZEBShMoUXfV7eOWZq` still exists; its project-domain inventory is now empty. It still has historical READY deployments. Do not delete it until canonical production runs the reviewed current-main candidate and all release checks pass.
- Railway project: `NotsipBook`, project ID `c84f8ea9-7c2f-4ea4-9ce5-ef8fdac264ad`, production environment ID `a03c887c-7452-40de-b89c-62527621313a`.
- Last successful Railway inventory (21 October) reported API deployment `411ef6c5-aed2-4e18-83f2-8c58dd25af78` `SUCCESS`/online, with PostgreSQL and Redis online and no active issues. The 23 October Railway connector calls for status, environment inventory, deployments, logs and metrics all requested interactive input and could not be refreshed; treat the 21 October state as historical, not current.
- The new Vercel production runtime log request for a 24-hour window failed because Hobby-plan retention is shorter; this is not evidence of zero errors. Retry only within the available retention window.
- The latest confirmed anonymous-session reproduction is 2026-11-06 10:14 Kigali: canonical and preview `/api/v1/auth/session` returned HTTP 200 with `authenticated:false`; five of six ICE entries had non-empty `username` and `credential` fields, and one had a non-empty `credentialType`. No values were retained. The exact serving backend/origin remains unverified because Railway reads are blocked; the production alias currently maps to old commit `bf01c86`.
- User reports from recent hands-on testing: posting recovered after changes; larger video uploads remain painfully slow. Voice-message status needs a fresh real test. These are reports, not independently reverified in this audit.

## Immediate critical path

1. Verify the new deployment through available production-safe tests: frontend HTTP response, login/session, post creation, image/video/reel publishing, media playback, messaging/calls where possible, and API health.
2. Inspect new Vercel project Git connection, environment-variable names/targets (never print secret values), API proxy origin, and Railway `APP_ORIGINS`; change only with evidence.
3. Preserve the verified canonical alias on the new project and retain the old production deployment as rollback evidence; do not make another domain assignment change during diagnosis.
4. After a reviewed current-main production candidate passes the security/audit gates, promote that candidate within the new project and repeat critical smoke tests through `notsipbook.vercel.app`.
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
- Source inspection confirms `next.config.mjs` hardcodes the API rewrite origin to `notsipbook-api-production-871f.up.railway.app`. The Vercel environment inventory also lists encrypted `API_PROXY_ORIGIN` variables, but the inspected rewrite does not read them. Treat the Railway service behind the hardcoded host as the primary target; do not change proxy or environment settings until its active deployment and rollback path are confirmed. Direct Railway inspection remains blocked in this non-interactive run. Deploy the sanitized backend only after confirming the intended service and rollback path, then rotate/revoke exposed TURN material and verify anonymous responses contain ICE URLs only plus authenticated calling/two-device setup.
- Inspect media storage read-only and establish whether the missing reel is recoverable. Run authenticated login, publishing, media upload/playback, voice, and two-device call smoke tests on the intended release.
- Only after those gates pass, promote the verified Vercel candidate, move `notsipbook.vercel.app`, repeat canonical-host smoke tests, and then provide the old-project deletion confirmation link for founder action.
- No production deployment, credentials, data, media, volumes, or domain assignments were changed in this run. No continuous monitoring is claimed.



## Latest live check — 2026-10-29 07:55 UTC

### Vercel deployment and HTTP
- New project `prj_1Wnhts9DBP1p6B3w0Z9AKTKXKu8r` still reports `live: false`. Latest project deployment pointer `dpl_AfJ14rDN7r7MvdbpbAhWwoqHC4Ft` is `CANCELED`; the latest successful preview `dpl_AkUrdDXMLKrLWebnMBAo3dWQmtym` is `READY`, target `null`, commit `ebd09b9d16e5325cbc043e7bb4221c18a33baa30`. It is not a production deployment.
- Production-target deployment `dpl_5SYUrefvNJbXCsPeQnsh54K2UvCm` remains `READY` on older commit `bf01c86cc91a7132b5232d2c63c824d7be6bb273`. `notsipbook-ten.vercel.app` maps to that older deployment in the new project. The latest READY preview has only `notsipbook-git-main-notsipbook.vercel.app`.
- `notsipbook.vercel.app` remains attached to old project `prj_fzh2A7ryiLpZEBShMoUXfV7eOWZq`, whose production-target deployment `dpl_B1VfNbAZRAuzvVWCNZGQoPqTsfrr` is `READY`. The canonical domain is absent from the new project's domain list.
- Vercel fetch checks at this run: preview `/welcome`, `/login`, `/manifest.webmanifest`, and `/api/health` returned HTTP 200. The temporary hostname's `/api/health` and the canonical hostname's `/welcome`, `/api/health` also returned HTTP 200. The health body via the preview proxy reported API `ok`, database `ready`, Redis `ready`, and TURN configured.
- Anonymous `GET /api/v1/auth/session` returned HTTP 200 with `authenticated: false` and six ICE-server entries on the current READY preview, temporary hostname, and canonical hostname. Authentication field names (`username`, `credential`, and `credentialType`) were present; no values were retained. This remains a live security failure.

### Backend source and release signal
- Current `main` source `backend/src/lib/webrtc.ts` sanitizes anonymous ICE entries to URLs only. However, `next.config.mjs` hardcodes the frontend rewrite origin to `https://notsipbook-api-production-871f.up.railway.app`, so all tested Vercel hostnames use the same Railway API path. The observed response indicates that the serving backend has not adopted the sanitized behavior or is running a different code/configuration path.
- GitHub combined status for `main` HEAD `34bc08d3416959dc738336fa5fcbb58c3c5aab29` reports `NotsipBook - NotsipBook-api` as `failure`, linking to Railway deployment `a860aab3-2af4-4e64-8366-b4d3c59094e7`. This is an actionable deployment failure signal, but the failure stage/root cause is not available from the linked context.
- Railway environment inventory, service status, deployment list, HTTP metrics, logs, and deployment diagnosis all returned `User input required` in this non-interactive run. A direct network request from the execution container also failed at DNS resolution. Therefore current API/PostgreSQL/Redis service states, active API commit, current 5xx rate/latency, and media-volume contents are not freshly verified.
- Vercel grouped runtime errors showed no clusters for the last 24 hours; the 30-minute error/warning/fatal runtime-log query returned no entries. These are limited observations, not proof of zero errors. The one-hour query was rejected due to Hobby-plan retention.

### Media, workflows, and release decision
- The 2026-10-13 baseline of `169/6,909` 5xx and the missing reel-media `ENOENT` remain unresolved as recovery/integrity claims. No read-only volume inventory was obtained, and missing bytes are not verified or recovered. Do not delete media rows, files, volumes, or production data.
- Authenticated login/session refresh, post/reel publishing, media upload/playback, voice-message persistence/playback, and real two-device calls were not tested end to end in this run.
- Remote Desktop Commander reports all authorized devices offline, so no terminal fallback is available for Railway inspection in this run.
- Gmail search for recent NotsipBook, reel/upload, voice-message, and login complaints returned `User input required`; no support inbox could be triaged and no customer replies were sent.
- The preview and canonical HTML still include `maximum-scale=1, user-scalable=no`; mobile browser zoom remains a lower-priority accessibility issue tracked in [#31](https://github.com/notsip9/NotsipBook/issues/31).
- **HOLD:** do not promote the preview, move `notsipbook.vercel.app`, or retire the old Vercel project. Keep [security release gate #26](https://github.com/notsip9/NotsipBook/issues/26) open. The exact candidate's CI run `39926363699` passed its `Validate, Test, Build` job, including the production dependency audit, but that does not clear the live backend exposure or the failing Railway status.
- No production deployment, credentials, media, volumes, or domain assignments were changed. No continuous monitoring is claimed.


## Latest live check — 2026-10-30 07:45 UTC

### Vercel deployment, ownership, and HTTP
- New project `prj_1Wnhts9DBP1p6B3w0Z9AKTKXKu8r` still reports `live: false`. Its latest project deployment pointer `dpl_AfJ14rDN7r7MvdbpbAhWwoqHC4Ft` is `CANCELED`. Latest successful preview `dpl_AkUrdDXMLKrLWebnMBAo3dWQmtym` is `READY`, target `null`, commit `ebd09b9d16e5325cbc043e7bb4221c18a33baa30`, alias `notsipbook-git-main-notsipbook.vercel.app`.
- `notsipbook-ten.vercel.app` resolves to production-target deployment `dpl_5SYUrefvNJbXCsPeQnsh54K2UvCm` on older commit `bf01c86cc91a7132b5232d2c63c824d7be6bb273`. New-project custom-domain inventory contains only `notsipbook-ten.vercel.app`; canonical `notsipbook.vercel.app` is absent.
- Separate old-account project inspection confirms canonical `notsipbook.vercel.app` is verified and attached to old project `prj_fzh2A7ryiLpZEBShMoUXfV7eOWZq`. Do not move or delete it until cutover gates pass.
- Fresh HTTP checks: preview `/welcome`, `/login`, `/manifest.webmanifest`, `/api/health`, and `/api/v1/platform/runtime` returned 200; temporary hostname `/welcome` and `/api/health` returned 200; canonical `/welcome` returned 200.
- Preview and temporary-host `/api/health` responses reported API `ok`, database `ready`, Redis `ready`, and TURN configured. These are proxy health results, not direct Railway inspection or end-to-end workflow proof.

### Anonymous TURN exposure and source state
- Fresh unauthenticated `GET /api/v1/auth/session` checks on preview, temporary hostname, and canonical hostname returned HTTP 200 with `authenticated: false`, six ICE-server entries, and authentication field names present on five entries (`username` and `credential`; `credentialType` also present). Values were not retained or recorded. This remains a live security failure.
- Current `main` helper `backend/src/lib/webrtc.ts` still strips authentication fields for anonymous users. `next.config.mjs` hardcodes the API rewrite origin to `https://notsipbook-api-production-871f.up.railway.app`, so the tested Vercel hosts share that backend path.
- Main HEAD is `34bc08d3416959dc738336fa5fcbb58c3c5aab29`. Comparing it with security candidate `ebd09b9d16e5325cbc043e7bb4221c18a33baa30` shows seven commits ahead, with only `docs/OPERATIONS_MASTER_STATUS.md` changed. The application source therefore remains the same as the audited security candidate.
- GitHub combined status for main HEAD reports `NotsipBook - NotsipBook-api` as `failure`, linked to Railway deployment `a860aab3-2af4-4e64-8366-b4d3c59094e7`. This is a current failing release signal; its root cause was not retrievable.
- Security release gate [#26](https://github.com/notsip9/NotsipBook/issues/26) remains open. Candidate CI run [#39926363699](https://github.com/notsip9/NotsipBook/actions/runs/39926363699) passed its production dependency audit and build, but source CI does not clear the live exposure.

### Railway, telemetry, storage, and workflows
- Railway `whoami`, project listing, environment inventory/status, deployment listing, API service description, failed-deployment diagnosis, and build/deploy logs all returned `User input required` in this non-interactive run. Direct Railway health URL was also inaccessible via the web fetch path. API/PostgreSQL/Redis direct state, active API commit, current logs, media volume contents, and rollback configuration are not freshly verified.
- Vercel grouped runtime errors returned no clusters for the last 24 hours; the last-30-minute error/warning/fatal runtime-log query returned no entries. These are limited Vercel observations, not proof of zero API errors.
- Current Railway 5xx rate and latency percentiles are unavailable. The historical 2026-10-13 baseline `169/6,909` remains unresolved as a recovery claim.
- Missing reel-media `ENOENT` remains unresolved at the storage-integrity level: no read-only volume inventory or byte recovery verification was possible. Do not delete media rows, files, volumes, or production data.
- Authenticated login/session refresh, post/reel publishing, image/video upload and playback, voice-message persistence/playback, and real two-device calls were not tested end to end.
- Preview login HTML still declares `maximum-scale=1, user-scalable=no`; mobile browser zoom remains tracked in [#31](https://github.com/notsip9/NotsipBook/issues/31).
- Gmail support searches returned `User input required`; no incoming complaints could be triaged, and no customer replies or drafts were created.

### Release decision
- **HOLD.** Do not promote the preview, move `notsipbook.vercel.app`, or retire the old Vercel project. First restore authorized Railway access, inspect and remediate the failed API deployment, deploy the sanitized backend with a rollback path, verify anonymous ICE responses contain no authentication fields, safely rotate exposed TURN material, and verify authenticated two-device calling plus critical content/media workflows.
- No production deployment, credentials, media, volumes, or domain assignments were changed in this check. No continuous monitoring is claimed.


### Supplemental checks — 2026-10-30 07:47 UTC
- Canonical `/api/health` returned HTTP 200; body reported API `ok`, database `ready`, Redis `ready`, and TURN configured.
- Preview runtime feature flags report `social.posts`, `social.reels`, `messaging.text`, `messaging.attachments`, `messaging.voice`, `calls.voice`, and `calls.video` enabled. These are configuration flags only; they do not prove authenticated publishing, media, voice, or call workflows.
- Fresh preview `/login` HTML still declares `maximum-scale=1, user-scalable=no`; preserve [accessibility issue #31](https://github.com/notsip9/NotsipBook/issues/31) for the mobile zoom fix.


## Supplemental live verification — 2026-10-30 10:19 UTC

### Fresh anonymous session checks
- Read-only Vercel fetches were performed against the READY preview hostname, `notsipbook-ten.vercel.app`, and canonical `notsipbook.vercel.app`.
- All three anonymous `GET /api/v1/auth/session` requests returned HTTP 200 with `authenticated: false`.
- Each response contained six ICE-server entries. Five entries exposed `username` and `credential` field names; one entry also exposed `credentialType`. No credential values were retained, copied, or logged in this report.
- This is a fresh reproduction at approximately 10:19 UTC, not a historical-only finding. Keep issue [#26](https://github.com/notsip9/NotsipBook/issues/26) open. The founder previously confirmed TURN credentials were rotated; this run does not reopen routine credential rotation as an outstanding task. The current finding is response-shape: anonymous sessions still serialize authentication-field names. The immediate fix is to remove `username`, `credential`, and `credentialType` from anonymous responses. Only consider additional rotation if a post-sanitization investigation confirms that active credential values were still being returned.

### Current Vercel project and domain metadata
- New project `prj_1Wnhts9DBP1p6B3w0Z9AKTKXKu8r` still reports `live: false`. Its latest deployment pointer `dpl_AfJ14rDN7r7MvdbpbAhWwoqHC4Ft` is CANCELED. Latest successful preview `dpl_AkUrdDXMLKrLWebnMBAo3dWQmtym` is READY, `target: null`, on commit `ebd09b9d16e5321cbc043e7bb4221c18a33baa30` (full SHA from deployment metadata: `ebd09b9d16e5321cbc043e7bb4221c18a33baa30`).
- The new project's attached-domain endpoint lists only `notsipbook-ten.vercel.app`. Old project `prj_fzh2A7ryiLpZEBShMoUXfV7eOWZq` still has verified canonical `notsipbook.vercel.app`; its latest deployment metadata is READY with target `production`. No domain was moved.
- New project's production-target deployment remains the older commit `bf01c86cc91a7132b5232d2c63c824d7be6bb273`. Do not promote the preview or retire the old project.

### GitHub / Railway signal and remaining evidence gaps
- GitHub combined status for main commit `34bc08d3416959dc738336fa5fcbb58c3c5aab29` still reports `NotsipBook - NotsipBook-api` as FAILURE, linked to Railway deployment `a860aab3-2af4-4e64-8366-b4d3c59094e7`.
- Railway service listing again returned `User input required` in this non-interactive run. Direct API/PostgreSQL/Redis state, active backend revision, deployment logs/diagnosis, current 5xx/latency, and media-volume integrity remain unverified. Do not infer backend health from the proxied health route alone.
- Vercel grouped runtime-error query returned no clusters for the selected 24-hour window. This limited result does not clear the security exposure or the failing Railway API status.
- Authenticated login/session, post/reel publishing, media upload/playback, voice persistence/playback, and real two-device calls remain unverified end to end. Historical 2026-10-13 `169/6,909` 5xx baseline and missing reel-media `ENOENT` remain unresolved.

### Release decision and execution record
- **HOLD.** Identify the active Railway API/proxy serving the tested responses; sanitize anonymous ICE configuration; verify anonymous responses contain ICE URLs only and no authentication-field names. The founder-confirmed prior TURN rotation is not reopened here; only reassess rotation if active values are verified in the response. Restore authorized Railway read access and verify the backend deployment/rollback path. Run authenticated two-device calling and login, post, media, and voice smoke tests; inspect media storage read-only.
- Only after all release gates pass should the verified Vercel candidate be promoted, canonical `notsipbook.vercel.app` moved, canonical-host smoke tests repeated, and the old project retired.
- No production code/configuration, credentials, deployment, media, volumes, or domain assignments were changed. No continuous monitoring is claimed.


## Daily health audit — 2026-10-31 07:42 UTC (fresh Vercel/GitHub checks; Railway reads blocked)

### Repository and release candidate
- Private source repository `notsip9/NotsipBook` remains on default branch `main`. Latest main commit observed: `34bc08d3416959dc738336fa5fcbb58c3c5aab29`.
- Compare from audited application-code merge `ebd09b9d16e5325cbc043e7bb4221c18a33baa30` to current main shows seven commits, all changes confined to `docs/OPERATIONS_MASTER_STATUS.md`; no application source files changed in that range.
- GitHub combined status on current main still reports `NotsipBook - NotsipBook-api` as FAILURE, linked to Railway deployment `a860aab3-2af4-4e64-8366-b4d3c59094e7` (service `3f94b394-f063-462d-a6ed-1f53db72a872`).
- Issue [#26](https://github.com/notsip9/NotsipBook/issues/26) remains OPEN. Existing exact-candidate CI evidence `39926363699` records passing regression tests, production dependency audit, migrations, source validation, and production build. Do not bypass the audit gate.

### Vercel deployment, domains, and HTTP
- New project `prj_1Wnhts9DBP1p6B3w0Z9AKTKXKu8r` (team `team_zA8MHYbMr5dN3WPBtfuIHF7r`) still reports `live: false`. Latest project deployment pointer `dpl_AfJ14rDN7r7MvdbpbAhWwoqHC4Ft` is CANCELED.
- Latest successful preview is `dpl_AkUrdDXMLKrLWebnMBAo3dWQmtym`, READY on exact commit `ebd09b9d16e5325cbc043e7bb4221c18a33baa30`, target `null`. Its alias is `notsipbook-git-main-notsipbook.vercel.app`.
- New project's current production-target deployment remains `dpl_5SYUrefvNJbXCsPeQnsh54K2UvCm`, READY on older commit `bf01c86cc91a7132b5232d2c63c824d7be6bb273`. Alias inspection confirms `notsipbook-ten.vercel.app` and `notsipbook-notsipbook.vercel.app` still belong to that older deployment; the latest preview does not own the temporary hostname.
- New project's attached-domain list contains only `notsipbook-ten.vercel.app`. The canonical `notsipbook.vercel.app` remains verified on old project `prj_fzh2A7ryiLpZEBShMoUXfV7eOWZq`; old-project metadata reports its latest deployment READY with production target. No domain or alias was changed.
- Fresh HTTP checks on the actual READY preview: `/welcome` 200, `/login` 200, `/manifest.webmanifest` 200, `/api/health` 200. `/api/health` also returned 200 on the temporary hostname and canonical hostname; response reports API `ok`, database `ready`, Redis `ready` with a successful `SET` probe, and TURN configured. These are proxied health checks, not direct Railway service verification.
- The actual preview's welcome/login HTML still sets `maximum-scale=1, user-scalable=no`, preventing mobile browser zoom. Existing accessibility issue [#31](https://github.com/notsip9/NotsipBook/issues/31) remains applicable.

### Anonymous session response-shape finding
- Fresh unauthenticated `GET /api/v1/auth/session` requests to the actual READY preview, temporary hostname, and canonical hostname each returned HTTP 200 with `authenticated: false`. All three responses contained six ICE-server entries and the field names `username`, `credential`, and `credentialType`.
- Credential values were not inspected, retained, copied, or logged. Field-name presence alone does **not** prove active credential values were returned. Founder-confirmed prior TURN rotation remains acknowledged; this run does not recommend another rotation absent evidence that active values are present.
- These API responses were cache MISS and carried Railway edge/request headers, so this is a fresh proxied backend response, not only a cached static page.
- Main source `backend/src/lib/webrtc.ts` strips authentication fields from anonymous ICE-server objects. However, `next.config.mjs` hardcodes the Railway API origin rather than reading `API_PROXY_ORIGIN`. The new Vercel project has `API_PROXY_ORIGIN` variables for preview/development and production targets, but their values were not decrypted or displayed and the current rewrite does not consume them. This is a concrete configuration/source mismatch to review after the serving Railway deployment is accessible.
- Keep issue #26 OPEN until the live anonymous response contains ICE URLs only (no authentication field names), then verify authenticated TURN/calling behavior and the full critical workflow gate.

### Vercel telemetry and Railway access limitation
- Vercel grouped runtime errors: no clusters in the selected last-24-hour window. Vercel runtime logs: no error/warning/fatal entries in the last 30 minutes. These bounded observations do not prove absence of faults.
- Railway `whoami`, environment inventory, environment status, service listing/description, deployment list/diagnosis, build/deploy/HTTP logs, request counts, 5xx rate, and latency queries all returned `User input required` in this non-interactive run.
- Therefore API/PostgreSQL/Redis direct state, active API source revision, failed deployment diagnosis, current 5xx rate/latency, and volume contents remain unverified. The proxied health response is not a substitute for those reads.
- Historical `169/6,909` 5xx baseline from 2026-10-13 remains unresolved as a recovery claim. Missing reel-media `ENOENT` remains unresolved at the storage-integrity level; no read-only volume inventory or missing-object byte verification was possible.
- No media rows, files, volumes, credentials, runtime variables, production data, deployments, or domain assignments were changed.

### Critical workflow and support status
- Authenticated login/session lifecycle, post/reel publishing, media upload/playback, voice-message persistence/playback, and real two-device calls were not tested end to end in this run. No disposable test-account workflow was available.
- Gmail support search returned `User input required`; no support inbox complaints were reviewed and no external customer replies were sent.
- Decision remains **HOLD**. Restore authorized Railway read access; inspect the failed API deployment and exact serving source/proxy path; apply the smallest tested backend correction with rollback; then verify anonymous response shape and authenticated calls. Inspect media storage read-only. Promote Vercel, move the canonical domain, and retire the old project only after the dependency audit and critical smoke tests pass.
- This is a point-in-time audit, not continuous monitoring.


### Supplemental TURN secret-presence verification — 2026-10-31 07:45 UTC
- A second privacy-safe parse inspected only field presence, value type, and whether strings were empty; no TURN values were printed, retained, copied, or logged.
- On the READY preview, temporary hostname, and canonical hostname, the anonymous session response was HTTP 200 with `authenticated: false`. Five of six ICE entries contained **non-empty** `username` and `credential` strings; one of those also contained a non-empty `credentialType`. The first ICE entry had no authentication fields.
- This now verifies that non-empty authentication material—not merely field names—is serialized in fresh unauthenticated responses (all requests were cache MISS and carried Railway edge headers). Treat the currently returned TURN material as compromised. The founder-confirmed earlier rotation remains acknowledged, but this fresh evidence warrants another controlled rotation/revocation after the serving API has been sanitized.
- Railway access remains blocked by `User input required`; no service deployment, runtime variable, TURN secret, or provider setting was changed. Required order: identify/fix the actual serving backend, verify anonymous responses contain ICE URLs only, rotate/revoke the material returned before sanitization, then verify authenticated TURN and two-device calling.


### Growth desk verification — 2026-10-31 (11:42 Kigali run)

#### Anonymous session credential exposure — freshly reverified
- Fresh, uncached anonymous `GET /api/v1/auth/session` requests were made against the READY preview hostname, the temporary `notsipbook-ten.vercel.app` hostname, and the canonical `notsipbook.vercel.app` hostname.
- All three returned HTTP 200 with `authenticated: false`, six ICE-server entries, and five entries containing **non-empty** `username` and `credential` strings. One of those five also contained a non-empty `credentialType`. Requests were cache MISS and carried Railway edge headers. No credential values are reproduced in this document.
- Treat the material returned to anonymous callers as compromised. The founder-confirmed earlier TURN rotation remains acknowledged; this is fresh evidence of a response-serialization leak, not a routine rotation reminder. No credentials, provider settings, or production variables were changed in this run.
- Main-branch source review found that the anonymous branch in `backend/src/modules/auth/routes.ts` calls `buildRuntimeConfig()` without a user ID, while `backend/src/lib/webrtc.ts` is designed to return URL-only ICE entries for anonymous callers. The live response contradicts that source behavior.
- `next.config.mjs` currently pins API/socket/storage rewrites to `https://notsipbook-api-production-871f.up.railway.app`; it does not consume the project's `API_PROXY_ORIGIN` variable. The Vercel proxy response carries Railway edge headers. Railway workspace/service/deployment/log/status reads all returned `User input required` in this non-interactive run, so the exact serving deployment, commit, and upstream path remain unverified. A stale/different Railway API revision or another upstream path is plausible, but not yet proven.
- Required order: restore authorized Railway read access; identify the actual serving API service, deployment, and commit; make the smallest response-shaping correction in that serving code; deploy with rollback available; verify on all three hostnames that anonymous responses contain ICE URLs only and no authentication fields; then revoke/rotate the material exposed before sanitization; finally verify authenticated TURN and a real two-device call. Keep GitHub issue #26 OPEN. Do not blindly change proxy variables or redeploy before identifying the actual upstream.

#### Vercel, hosting terms, and bounded health checks
- New Vercel project `notsipbook` still reports `live: false`. Its latest deployment pointer is CANCELED; the latest READY deployment is preview-only on code commit `ebd09b9d16e5325cbc043e7bb4221c18a33baa30` with no production target. The production-target deployment remains on older commit `bf01c86cc91a7132b5232d2c63c824d7be6bb273`.
- The canonical `notsipbook.vercel.app` remains attached to the old Vercel project. The new project has `notsipbook-ten.vercel.app` as its verified project domain and preview aliases; no domain or alias was changed.
- Preview `GET /api/health` returned HTTP 200 with API status OK, database READY, and Redis READY. Vercel reported no grouped runtime errors in the selected last-24-hour window and no error/fatal logs in the selected last-30-minute window. These are bounded observations, not end-to-end workflow proof.
- Both connected Vercel teams currently report the Hobby plan. Vercel's Terms of Service (last updated 2026-10-19) restrict Hobby to personal/non-commercial use. If NotsipBook is used for commercial or revenue-related purposes, use Pro/Enterprise or obtain written clarification before that use; Pro is published at $20 per seat/month with a $20 usage credit. No plan was changed.
- Railway plan, service health, deployment state, HTTP metrics, logs, and media-volume integrity remain unverified because the connector requires interactive input.

#### CI and review status
- The previous inspected CI run on PR #32's documentation branch failed the Production Dependency Audit: seven advisories were reported (one high, four moderate, two low). After this documentation update, a new CI run (#183) started; dependency installation, Prisma generation and migrations completed, and unit tests were still in progress at the last check. The audit/build results are not yet known. These are branch-level checks and do not by themselves establish the dependency state of the current production deployment. No dependency changes were made in this operations run.
- PR #32 remains open, draft, and unmerged. PR #29 remains open, draft, and unmerged; it is currently reported as not mergeable. No PR was merged and no production code/configuration was changed.

#### Publishing permissions
- vidIQ returned zero connected YouTube channels and zero connected Instagram accounts.
- No Facebook publishing connector is available in the current connected-tool inventory.
- No content was published or scheduled.

#### Execution record
No grant/accelerator applications submitted; no investor, institution, hospital, NGO, candidate, or agent contacted; no offers, negotiations, hiring, payments, or advertising; no content published; no production deployment, domain, credential, variable, media, or data mutation.


## Scheduled growth/operations audit — 2026-10-31 10:09 UTC (12:09 Kigali; provider metadata and GitHub CI only)

### Repository and CI
- GitHub combined status on main commit `34bc08d3416959dc738336fa5fcbb58c3c5aab29` reports the `NotsipBook - NotsipBook-api` Railway check as **FAILURE**, linked to service `3f94b394-f063-462d-a6ed-1f53db72a872` and deployment `a860aab3-2af4-4e64-8366-b4d3c59094e7`. The Railway connector's project/service/environment reads again returned `User input required`; the failure cause and current live service state are not verified.
- PR #32 head `1dd0bd1c6b93acf1bb52936278423796cfc45735` has CI run #184 **FAILED**. Dependency installation, Prisma generation/migrations, unit tests, and source validation passed; the production dependency audit failed and the production build was skipped. The audit reported 7 production dependency advisories: 1 high (Zod versions below 4.6.6), 4 moderate (fast-uri, minimatch, glob), and 2 low (fast-uri). This is a branch CI result; it does not independently prove which vulnerable packages are deployed in production. Do not bypass the gate.
- PR #32 remains open/draft/unmerged. PR #29 remains open/draft and GitHub currently reports `mergeable: false`; do not merge it until its branch/base conflict or stale state is resolved.

### Vercel provider metadata (read-only)
- New project `prj_1Wnhts9DBP1p6B3w0Z9AKTKXKu8r` still reports `live: false`. Its latest deployment pointer is CANCELED (`dpl_AfJ14rDN7r7MvdbpbAhWwoqHC4Ft)); the latest READY deployment is preview-only (`dpl_AkUrdDXMLKrLWebnMBAo3dWQmtym`, commit `ebd09b9d16e5325cbc043e7bb4221c18a33baa30`).
- The production-target deployment remains READY on older commit `bf01c86cc91a7132b5232d2c63c824d7be6bb273`. The new project's attached-domain list contains only `notsipbook-ten.vercel.app`; the old project still owns verified `notsipbook.vercel.app`. No domain, alias, deployment, or project was changed.
- Both connected Vercel teams currently report the Hobby plan. Vercel's 19 October 2026 Terms restrict Hobby to personal/non-commercial use; commercial use requires Pro or Enterprise. No upgrade or billing change was made.

### Security and workflow status
- The latest privacy-safe live endpoint verification remains the preceding 31 October 11:42 Kigali run: anonymous session responses on preview, temporary, and canonical hostnames contained non-empty TURN username/credential fields. No raw endpoint request was repeated in this 12:09 run. Keep issue #26 OPEN; treat the previously returned material as compromised and preserve the order: identify/sanitize the actual serving API, verify URL-only anonymous ICE entries, then revoke/rotate the exposed material and test authenticated two-device calling.
- No fresh authenticated login, publishing, media, voice, or call end-to-end tests were run. Railway health, active API revision, logs, metrics, and media-volume integrity remain unverified.

### Publishing and execution
- vidIQ reports zero connected YouTube channels and zero connected Instagram accounts. No Facebook publishing connector is available. Nothing was published or scheduled.
- No applications, messages, investor/institution/candidate contacts, hiring, offers, negotiations, payments, ad spend, production changes, domain changes, credential changes, or data/media mutations occurred.


### Vercel Hobby data-use risk — official terms checked 2026-10-31
- Both connected Vercel teams are confirmed on Hobby. Vercel's Terms of Service (updated 19 October 2026) restrict Hobby to personal/non-commercial use.
- The same Terms state that content submitted to Vercel on Hobby or trial Pro may be used to train Vercel/third-party AI/ML models and shared with third parties for product development. Paid Pro does not enable model training by default; the Terms describe opt-out controls and Enterprise as another route.
- Because NotsipBook is a medical-professional platform, do not place patient data, sensitive clinician communications, identity documents, or confidential institutional content on these Hobby deployments. Continue with synthetic test data only until the commercial plan, model-training setting, data-processing terms, and required privacy/security controls are reviewed. No compliance status is asserted. No plan or settings were changed.
- Official terms: https://vercel.com/legal/terms


### CI follow-up after documentation commit — 2026-10-31 10:19 UTC
- After documentation-only commit `d3f929499cc974ffbbedbaf627a67d103f083607`, CI run #187 (`41192258923`) was canceled after unit tests passed; source validation was canceled and the production dependency audit/build were skipped. A newer documentation-only head `0b6a15249ce75825de420bc9535a2cdababbc83a` had CI run #188 (`41192354526`) queued at the latest poll; no audit/build result was available. This is CI on the documentation PR branch, not a production deployment test.


## Daily production health — 2026-11-01 08:09 UTC (fresh Vercel/GitHub; Railway administrative reads blocked)

### Vercel deployment, frontend HTTP, and domain ownership
- New Vercel project `prj_1Wnhts9DBP1p6B3w0Z9AKTKXKu8r` under team `team_zA8MHYbMr5dN3WPBtfuIHF7r` reports `live: false`. Its latest project pointer is canceled deployment `dpl_AfJ14rDN7r7MvdbpbAhWwoqHC4Ft`.
- Latest successful preview `dpl_AkUrdDXMLKrLWebnMBAo3dWQmtym` is READY on `ebd09b9d16e5325cbc043e7bb4221c18a33baa30`, target `null`, with only the git-main alias. The current production-target deployment remains `dpl_5SYUrefvNJbXCsPeQnsh54K2UvCm`, READY on older `bf01c86cc91a7132b5232d2c63c824d7be6bb273`.
- New-project domain inventory contains only `notsipbook-ten.vercel.app`. Alias lookup confirms that hostname still targets the older production deployment, not the latest preview. Canonical `notsipbook.vercel.app` is verified on old project `prj_fzh2A7ryiLpZEBShMoUXfV7eOWZq` and currently targets its READY production deployment `dpl_B1VfNbAZRAuzvVWCNZGQoPqTsfrr`. No alias/domain changes were made.
- On the actual READY preview, `/welcome`, `/login`, `/manifest.webmanifest`, `/api/health`, and `/api/v1/platform/runtime` returned HTTP 200. `/api/health` also returned HTTP 200 on the temporary and canonical hostnames; proxied health fields reported API `ok`, database `ready`, and Redis `ready`. These are proxy-path checks, not direct Railway service verification.
- Preview welcome/login HTML still declares `maximum-scale=1, user-scalable=no`; mobile browser zoom remains disabled. Keep issue #31 open.

### Anonymous TURN response — non-empty values confirmed safely
- Fresh unauthenticated `GET /api/v1/auth/session` requests to the READY preview, temporary hostname, and canonical hostname each returned HTTP 200 with `authenticated: false`.
- A privacy-safe parser inspected only field presence/type/non-empty booleans and did not print, copy, retain, or log any credential values. Each response contained six ICE entries; five had non-empty `username` and `credential` strings, and one of those also had non-empty `credentialType`. Treat the currently returned TURN material as compromised.
- Source on main still has the intended anonymous sanitization: `backend/src/lib/webrtc.ts` returns URL-only ICE entries when no user ID is present, and `backend/src/modules/auth/routes.ts` calls `buildRuntimeConfig()` without a user for anonymous sessions. `next.config.mjs` still hardcodes the Railway API proxy origin. The response contradicts the source helper; the serving API deployment/source or proxy path must be identified before changing it.
- Do not blindly change `API_PROXY_ORIGIN` or deploy/restart services. First inspect the actual Railway service, live source/commit, proxy origin and rollback path; deploy the smallest verified backend correction; confirm anonymous responses contain ICE URLs only; then revoke/rotate the material returned before sanitization and verify authenticated TURN/two-device calling.

### Dependency audit — newer failure on current dependency graph
- Current PR #32 head `97ab3d54b557f606ee26fae3be45762024d98e54` CI run `41192419200` completed FAILED at `Production dependency audit`; unit tests, Prisma generation/migrations, and source validation had passed before the audit step.
- The audit reported seven advisories: one high, four moderate, two low. Current main and PR #32 have identical blob SHAs for `package.json`, `pnpm-lock.yaml`, and `pnpm-workspace.yaml`; the lockfile resolves `zod@3.25.76`, `fast-uri@3.1.8`, `glob@13.0.6`, and `minimatch@10.2.4`.
- Advisory fixed versions identified from the upstream GitHub advisory/release records: Zod 4.6.6, fast-uri 3.1.9, minimatch 11.0.1, and glob 14.0.2. Zod, minimatch and glob require major-version compatibility review; do not apply blanket overrides without checking peer constraints and running unit/type/build tests. Regenerate the lockfile with pnpm, run the complete production audit and build, and verify the exact commit before release.
- Earlier candidate CI `39926363699` passed on 2026-10-23, but it predates the later minimatch/glob advisories and does not override the newer failing audit. Keep issue #26 OPEN; never bypass the audit gate.

### Railway, metrics, logs, media, and workflow limits
- Railway `whoami`, environment inventory/status, API service description, failed deployment diagnosis, build/deploy/HTTP logs, 24-hour request counts, 5xx rate, and latency calls all returned `User input required` in this non-interactive run.
- GitHub combined status for main `34bc08d3416959dc738336fa5fcbb58c3c5aab29` still reports the Railway API check as FAILURE, linked to deployment `a860aab3-2af4-4e64-8366-b4d3c59094e7`. Root cause, active API revision, direct API/PostgreSQL/Redis status, current 5xx rate and p50/p95/p99 remain unverified.
- Vercel grouped runtime errors returned no clusters for 24h; Vercel error/warning/fatal logs returned no entries for 30m. These bounded results do not prove the API is error-free.
- Historical 2026-10-13 `169/6,909` 5xx baseline remains unresolved as a recovery claim. Missing reel-media `ENOENT` remains unresolved at storage-integrity level; no read-only media-volume inventory or missing-object byte check was possible. Issue #6 remains open.
- Authenticated login/session lifecycle, post/reel publishing, media upload/playback, voice persistence/playback, and real two-device calls were not verified end to end. Gmail support search required interactive input; no support complaints were reviewed and no external replies were sent.
- No production deployments, runtime variables, credentials, media rows/files, volumes, production data, domains or aliases were changed. This is a point-in-time check, not continuous monitoring.

### Release decision
- **HOLD.** Do not promote the preview, move `notsipbook.vercel.app`, or retire the old Vercel project. Resolve the live anonymous TURN exposure, the current dependency audit failure, the failed Railway API deployment and critical workflow/storage gates first. Only after the new production target and canonical hostname pass smoke tests should the old-project deletion confirmation link be offered to the founder.


## Growth desk and provider recheck — 2026-11-01 11:45 Kigali

### Vercel account/project inventory (read-only)
- Re-enumerated both connected Vercel accounts. The newer project is prj_1Wnhts9DBP1p6B3w0Z9AKTKXKu8r (notsipbook) and the older project is prj_fzh2A7ryiLpZEBShMoUXfV7eOWZq (notsipbook).
- New project metadata still reports live: false. Its latest deployment pointer is dpl_AfJ14rDN7r7MvdbpbAhWwoqHC4Ft (CANCELED). The latest READY deployment returned by the deployment list is preview-only dpl_AkUrdDXMLKrLWebnMBAo3dWQmtym, target null, commit ebd09b9d16e5325cbc043e7bb4221c18a33baa30.
- New project's verified domain-list endpoint returns notsipbook-ten.vercel.app; canonical notsipbook.vercel.app is absent.
- Old project metadata reports live: false, while its latest deployment dpl_B1VfNbAZRAuzvVWCNZGQoPqTsfrr is READY with target production. Its verified domain list still contains notsipbook.vercel.app.
- No deployment, alias, project, domain, billing plan, or environment setting was changed. The Vercel tools used in this run did not expose billing-plan details. The last documented account-plan check (2026-10-31) reported both teams on Hobby; do not treat that as a fresh billing verification.

### GitHub and Railway
- GitHub combined status for main commit 34bc08d3416959dc738336fa5fcbb58c3c5aab29 reports NotsipBook - NotsipBook-api as failure, linked to Railway deployment a860aab3-2af4-4e64-8366-b4d3c59094e7. This is a failure signal; the root cause and failure stage were not returned.
- Railway list_projects again returned User input required in this non-interactive run. No fresh Railway service inventory, deployment diagnosis, logs, metrics, or volume inspection is claimed.
- PR #29 remains open/draft and GitHub reports mergeable: false; its base SHA is older than current main. PR #32 remains open/draft and GitHub reports mergeable: true; its latest head has no status records in the inspected response. Empty status records are not a passing CI result.

### Security endpoint verification boundary
- No new HTTP request was made to /api/v1/auth/session in this run. The latest documented live check remains 2026-10-31 11:42 Kigali and reported authentication fields in anonymous ICE entries. Issue #26 remains open; treat the latest recorded exposure as unresolved until a fresh privacy-safe test proves otherwise.
- Do not claim a fresh reproduction, a fix, or successful TURN credential remediation from this run. Do not change the API proxy, credentials, deployments, or domains without confirming the actual serving backend and rollback path.

### Growth and publishing controls
- Fresh vidIQ account checks returned zero connected YouTube channels and zero connected Instagram accounts. No Facebook publishing connector is available in the connected tools. No content was published or scheduled.
- Current official funding/accelerator research and the draft outreach, ambassador and organic campaign materials are recorded in docs/GROWTH_DESK_RESEARCH_2026-11-01.md on a separate review branch/PR. MIT Solve closes 2026-11-06 19:00 Kigali; 100x Impact closes 2026-11-02 (official page does not state a cutoff time); timbuktoo HealthTech LaunchPad applications are rolling for the December 2026 cohort onward.
- No grant/investor application, institutional inquiry, candidate contact, message, offer, negotiation, hiring, payment, ad purchase, or publication occurred.

### Current release and growth decision
- RELEASE HOLD remains. The Vercel metadata/domain inventory and GitHub Railway failure are not production workflow verification. Railway's actual service state, fresh API endpoint behavior, media integrity, and authenticated login/publishing/calling workflows remain unverified in this run.
- Keep public launch and public promotion on hold. Continue using synthetic data only until the hosting plan, data-use terms, privacy controls, and production security gates have been reviewed.


## CI recheck — 2026-11-01
- PR #32 CI run #191 completed with failure. Dependency installation, Prisma client generation, database migrations, unit tests and source validation passed. Production dependency audit failed; production build was skipped.
- The audit reported 7 advisories: 1 high (Zod; patched version >=4.6.6), 4 moderate (fast-uri two advisories; minimatch; glob), and 2 low (fast-uri two advisories). The output lists fast-uri patched at >=3.1.9, minimatch at >=11.0.1, and glob at >=14.0.2. Resolve through the dependency tree and verify runtime compatibility; do not force broad upgrades without review.
- PR #33 CI run #193 was still in progress at the last check; no result is claimed.
- PR #32 and PR #33 combined status responses contained no status records for their latest head commits. This does not mean checks passed.


## Weekly review — 2026-11-02

**Review scope:** GitHub, Vercel, Railway, vidIQ, Gmail support-search availability, current source, and official opportunity pages. This is a point-in-time review; no continuous monitoring is implied.

### Release and provider state

- **GitHub main:** latest main commit observed is `34bc08d3416959dc738336fa5fcbb58c3c5aab29` (28 October; operations documentation). No newer application-code commit was observed on main in this review. The combined status for this commit contains a failing `NotsipBook - NotsipBook-api` Railway check, targeting deployment `a860aab3-2af4-4e64-8366-b4d3c59094e7`. This check is a failure signal, but without Railway deployment details it does not establish whether the live process is down or what caused the failure.
- **Railway:** `list_projects`, `describe_environment`, `environment_status`, `list_deployments`, and `get_deployment_diagnosis` all returned `User input required` in the non-interactive run. Current API revision, deployment state, logs, database/Redis state, request errors, latency, volume utilization, and backup settings therefore remain unverified. Do not repeat the prior “API/database healthy” statement as a current finding.
- **New Vercel project (`notsip9@gmail.com` team):** project metadata reports `live=false`. Latest deployment pointer `dpl_AfJ14rDN7r7MvdbpbAhWwoqHC4Ft` is CANCELED on commit `ebd09b9`. The separate preview `dpl_AkUrdDXMLKrLWebnMBAo3dWQmtym` is READY on the same commit, but has no production target. The current production-target deployment `dpl_5SYUrefvNJbXCsPeQnsh54K2UvCm` is READY on older commit `bf01c86`. The new project currently has `notsipbook-ten.vercel.app` and generated Vercel aliases; it does not own the canonical `notsipbook.vercel.app`.
- **Old Vercel project:** provider domain listing confirms `notsipbook.vercel.app` remains verified on the old project. No domain transfer, project deletion, or production promotion was performed.
- **Vercel runtime errors:** the selected seven-day runtime-error aggregation returned “No runtime errors found”. This does not establish that all routes or backend requests are error-free. Vercel billing returned no charge data, and team metadata did not expose the current plan. The last recorded plan check (31 October) said the connected teams were on Hobby; reconfirm in the dashboard before commercial use.
- **API health:** no fresh health endpoint response could be retrieved in this run. The last successful health-probe evidence is historical (28 October) and is not a substitute for current Railway service/database inspection.
- **Anonymous WebRTC configuration:** the last recorded live anonymous-session check (31 October) still showed authentication fields in ICE-server entries, while current main source `backend/src/lib/webrtc.ts` contains the anonymous sanitization helper. The live serving API revision/proxy path has not been identified. Keep issue #26 open; do not treat TURN credential rotation as the fix for an endpoint that returns credential fields to anonymous sessions.
- **Vercel build configuration:** `package.json` declares pnpm 11.9.0 while `vercel.json` still pins pnpm 9.14.4. Draft PR #28 changes only the pinned Vercel install/build version; exact-head CI run `39928457711` passed. PR #28 remains draft and unmerged. Do not promote a production deployment while the security gate remains open.

### Dependency security and CI

- Latest documentation-branch CI runs `41294954547` (PR #32) and `41294901166` (PR #33) both completed with failure at **Production dependency audit**. Install, Prisma generation, migrations, unit tests, and source validation passed; production build was skipped after the audit failure.
- The audit reported **7 vulnerabilities: 1 high, 4 moderate, 2 low**:
  - `zod 3.25.76`: high severity, vulnerable below 4.6.6; the listed fix is a major-version line change and needs compatibility review before upgrading.
  - `fast-uri`: moderate and low advisories for versions below 3.1.9; patched version 3.1.9 or later.
  - `minimatch`: moderate denial-of-service advisory below 11.0.1.
  - `glob`: moderate cancellation-bypass advisory through 14.0.1; patched version 14.0.2 or later.
- Do not silence the audit or force major transitive upgrades without dependency-path review, unit/type/build tests, and endpoint regression checks. The earlier exact-candidate audit success (23 October) does not override this newer failing audit result.

### Product, support, authentication, accessibility

- **Authentication/admin:** issue #4 remains open. The founder-only production admin account has not been created or verified. Provisioning requires confirming the intended production database and backup, then verifying normal login and SUPER_ADMIN permissions. No login, refresh-session, logout, password-reset, or founder-admin end-to-end test was run in this review.
- **Messaging and calls:** no real two-account messaging, reconnect, voice-message, or two-device call test was completed. The anonymous ICE exposure remains a release blocker for calling.
- **Media:** issue #6 remains open. It records slow large-video uploads, historical local-media `ENOENT` failures, and full-object buffering before range delivery. Railway metrics/logs were unavailable, so no current upload p95, throughput, object-store durability, or playback result can be reported.
- **Customer support:** issue #2 remains open because the existing operations Support panel is staff-facing and the user-facing customer ticket path was not verified. PR #20 (customer-facing support requests) remains draft and unmerged. Gmail searches for NotsipBook/support complaints returned `User input required`; no complaint inbox could be reviewed in this non-interactive run.
- **Mobile accessibility:** current `app/layout.tsx` still sets `maximumScale: 1` and `userScalable: false`, confirming the zoom restriction in issue #31. No mobile device or browser zoom test was performed. Keep this behind the production security and critical workflow gates.
- **Product functionality:** the working build includes the implemented professional-community, messaging/collaboration, referrals, education, medical-search, payments/marketplace, creative/student-wellness and institutional/NGO/ministry workflows described in the product record. Their current production reliability and end-to-end behavior were not retested in this run; do not describe them as newly validated or publicly launched.

### Backups, storage and cost

- No current Railway volume listing, media-backend setting, backup schedule, backup artifact, restore test, or actual monthly bill was available. Repository backup scripts are not evidence that a production backup ran successfully.
- Railway's published pricing is usage-based: Hobby US$5/month with US$5 included usage; Pro US$20/month with US$20 included usage; CPU US$20/vCPU-month, RAM US$10/GB-month, egress US$0.05/GB, and volume storage US$0.15/GB-month. These are public unit prices, not NotsipBook's measured bill. See https://docs.railway.com/pricing/plans.
- Vercel's 19 October 2026 Terms say Hobby is for personal/non-commercial use and permit content on Hobby or trial Pro to be used for AI/ML training and shared with third parties for product development. Keep synthetic data only until the founder confirms a suitable commercial plan and the relevant data terms/settings. See https://vercel.com/legal/terms and https://vercel.com/changelog/updates-to-hobby-and-pro-terms-of-service.

### Opportunity pipeline and growth materials

- **100x Impact 2027/28:** official deadline is 2 November 2026 (today); the announcement gives no cutoff time. Selected ventures receive £150,000 catalytic grant funding and a 16-week accelerator/longer-term partnership. Worldwide, for-profit and nonprofit, including health; selection expects proven models, adoption evidence and a credible mass-scale pathway. NotsipBook's pre-public-launch stage is a weak fit without evidence. No application submitted.
- **MIT Solve 2027 Global Health:** deadline 6 November 2026, 12:00 EST / 19:00 Kigali. Prototype stage is explicitly accepted, including early working versions with zero users. All Solver teams receive a US$10,000 grant; selected Global Health teams also receive Collegium prize funding guaranteeing at least US$25,000. Confirm award stacking before stating a combined amount. Best immediate application fit if the founder can substantiate a frontline-workforce/continuity-of-care problem and implementation plan. No application submitted.
- **timbuktoo HealthTech LaunchPad:** rolling applications for Cohort 2 (December 2026). Requires African-based or Africa-targeting HealthTech, prototype/MVP, committed team, defined healthcare challenge and growth potential. Incubation, mentoring and investment-readiness support; no guaranteed cash award.
- **EF Hult Prize:** current registration page lists teams of 2–4 currently enrolled degree-seeking university/college students, all at least 18 by 28 February 2027. That date is an age-eligibility threshold, not a confirmed submission deadline; the registration page does not display a final deadline. Winning team prize is advertised as US$1m seed funding; competitive, not guaranteed.
- **Villgro MORE HEALTH for Africa Cohort 3:** official call remains listed as open and offers grants up to €80,000, but requires a post-revenue African social enterprise with approximately US$300,000 annual revenue, 100,000 people reached, a dedicated team and a US$1m+ raise plan. Not a current NotsipBook fit.
- **Refugee-founder route:** Inkomoko operates across Rwanda, including refugee-host communities, and offers tailored business learning/advisory, market linkages and affordable loans (including Islamic finance). This is not a grant; ask whether its advisory route fits a pre-revenue software venture before considering any borrowing. UNHCR's Refugee-led Innovation Fund 2025 call is closed; no 2026 call was verified. Its prior criteria required an existing team-led organization with at least 50% displaced/stateless leadership and a community track record; prior awards were up to US$45,000.
- **Closed/not open:** Hanga Venture Ignite currently says applications are not open. TEFConnect shows no programmes available; the 2026 Aguka cohort was selected in July. MEST AI Startup Program 2027 applications closed 20 July 2026 and its current cohort is full-time/residential in West Africa.
- **Strategic/pilot discovery:** NHIC provides formal digital-health proposal intake/review, not a grant. RHIA and UGHE Innovation Center are potential feedback/academic routes, not partners or pilots. Mastercard Foundation's Digital Skills for Employability programme is active in Rwanda through July 2028 and includes refugees, but is a skills/employment route rather than startup funding. Norrsken House Kigali lists Founder's Friday for 25 November 2026, 16:00–22:00.
- **Investor fit:** Africa Health Ventures is a seed-stage health fund seeking scale, not pilots; Seedstars Africa Ventures expects post-revenue growth; Launch Africa publishes a preference for commercial pilots, at least US$25k net MRR and 10%+ monthly growth. Defer investment pitches until evidence exists.
- **Cloud credits:** current official pages advertise AWS startup credits (up to US$200k across eligible startup programmes), Google Cloud Start (US$2k/12 months for qualifying under-24-month MVPs), Cloudflare for Startups tiers of US$5k/25k/100k/250k with progressively higher funding/traction/partner requirements, Microsoft for Startups up to US$150k over time, Vercel for Startups up to US$30k with approved-partner proof, and Fly.io up to US$15k for Seed/Series A VC- or accelerator-backed startups. These are credits, not cash; do not migrate the current stack or add a payment method just to pursue them.
- The detailed source-linked pipeline, outreach drafts, three-week content calendar, short-video scripts, platform captions, creative briefs, and transparent ambassador brief/application questions are in `docs/GROWTH_DESK_RESEARCH_2026-11-01.md` on PR #33's branch. Updated account check: vidIQ is authenticated as `danpistondedieu@gmail.com`, with zero YouTube channels and zero Instagram accounts; no Facebook publishing connector is available. No content was published or scheduled.

### Next actions (ordered)

1. Restore interactive Railway read authorization, then capture current API deployment/source revision, service logs, environment status, Postgres/Redis health, metrics, volumes, backup settings and billing.
2. Identify the live API origin/revision behind the anonymous session endpoint. Recheck only the response field names; do not copy credential values. Keep issue #26 open until the anonymous response is URLs-only and authenticated calls pass.
3. Re-run the production dependency audit on the exact release candidate. Review the Zod major upgrade and transitive package paths deliberately; do not bypass the gate.
4. Review PR #28's pnpm alignment separately; do not promote it to production until security and workflow gates pass.
5. Run authenticated login/session/admin, messaging, voice, two-device calls, media upload/playback/range-seek, and post/reel publishing tests using synthetic accounts and known-size media.
6. Verify a production database/media backup and a restore test; inspect actual volume use and invoices before any storage migration.
7. Remove the mobile zoom restriction in a separate tested change and verify browser zoom/responsive layout.
8. Only after release gates pass, move `notsipbook.vercel.app` to the new project, verify it directly, and only then consider old-project deletion.
9. Review MIT Solve before 6 November and timbuktoo for Cohort 2; do not invent traction or submit without founder approval.
10. Reconnect the intended social accounts before any publishing; keep all content drafts and ambassador recruitment on hold until approved.

**Execution boundary:** No application code, production environment, credential, data, media, volume, backup, billing plan, domain assignment, Vercel project, external message, funding application, social post, paid advertisement, hiring or payment was changed in this review.


### Documentation PR validation checkpoint — 2026-11-02

- PR #32 latest head `eb2e84e6643ad042788db5fd21280a1e18359f4e` has CI run `41414529361` in progress. At the latest check, dependency install, Prisma generation, migrations and unit tests had passed; source validation was still running; dependency audit and production build had not completed. Do not call this a passing check yet.
- PR #33 latest head `5352bfa561eb3d9587b916347b3db58c0d09e9df` has no new workflow run returned by the commit-run lookup at the latest check. Its previous run `41294901166` failed at the production dependency audit with the seven findings above.
- Both PRs remain draft/open and unmerged. The operations and growth updates are committed on their respective review branches only; `main` is unchanged.

## Daily production health — 2026-11-02 08:54–08:57 UTC

### Vercel deployment and HTTP
- New project `prj_1Wnhts9DBP1p6B3w0Z9AKTKXKu8r` still reports `live: false`. Latest project pointer `dpl_AfJ14rDN7r7MvdbpbAhWwoqHC4Ft` is CANCELED. Latest successful preview `dpl_AkUrdDXMLKrLWebnMBAo3dWQmtym` is READY on commit `ebd09b9d16e5325cbc043e7bb4221c18a33baa30`, `target: null`, with only the git-main preview alias. It is not production.
- Current production-target deployment in the new project is `dpl_5SYUrefvNJbXCsPeQnsh54K2UvCm`, READY on older commit `bf01c86cc91a7132b5232d2c63c824d7be6bb273`; its aliases include `notsipbook-ten.vercel.app`. New-project custom-domain inventory contains only `notsipbook-ten.vercel.app`.
- Old project `prj_fzh2A7ryiLpZEBShMoUXfV7eOWZq` still owns verified `notsipbook.vercel.app`; its deployment `dpl_B1VfNbAZRAuzvVWCNZGQoPqTsfrr` is READY with target `production` and the canonical alias. The canonical hostname is absent from the new project's domain list. No alias or domain was changed.
- Fresh Vercel fetches returned HTTP 200 for preview `/welcome`, `/login`, `/manifest.webmanifest`, and `/api/health`; temporary hostname `/welcome` and `/api/health`; and canonical `/welcome` and `/api/health` via the old account connection. Preview and canonical health responses reported API `ok`, database `ready`, Redis `ready`, and TURN configured. These are Vercel-proxy responses, not direct Railway service checks.
- The inspected preview, temporary and canonical HTML still sets `maximum-scale=1, user-scalable=no`; browser zoom remains disabled. Keep issue #31 open.
- New and old Vercel project error aggregation found no grouped runtime errors in the selected last 24 hours; the selected 30-minute error/warning/fatal runtime-log queries returned no records. Treat these as bounded observations, not proof of zero errors. Some HTML responses were edge-cache HITs; the immutable preview HTML response showed an Age header of about 10 days.

### Live anonymous TURN exposure — fresh direct response inspection
- A fresh anonymous GET to `/api/v1/auth/session` on the READY preview returned HTTP 200 with `authenticated:false`. Its six ICE entries included non-empty `username` and `credential` fields on five entries; the additional `credentialType` field was also non-empty. **No credential values were copied into this report, issue, or repository.** Treat the returned TURN material as exposed.
- Current `main` source `backend/src/lib/webrtc.ts` still strips all authentication fields for a missing user ID. `backend/src/modules/auth/routes.ts` invokes `buildRuntimeConfig()` for the unauthenticated session path. `next.config.mjs` still hardcodes the Railway API proxy origin to `https://notsipbook-api-production-871f.up.railway.app`.
- The serving backend therefore contradicts the checked-in anonymous-session behavior. Do not assume the source fix is deployed; inspect the actual Railway service/revision and proxy target. Sanitize the live response first, then revoke/rotate the material returned by the vulnerable endpoint and verify authenticated TURN plus real two-device calling.

### GitHub CI and dependency audit
- GitHub `main` is `34bc08d3416959dc738336fa5fcbb58c3c5aab29`; its combined status still reports `NotsipBook - NotsipBook-api` as FAILURE, linked to Railway deployment `a860aab3-2af4-4e64-8366-b4d3c59094e7`.
- PR #33 run `41414594340` completed with failure at Production dependency audit: 7 findings (1 high Zod, 4 moderate: fast-uri twice, minimatch, glob; 2 low fast-uri). Install, Prisma generation, migrations, unit tests and source validation passed; production build was skipped. The audit log lists patched versions fast-uri >=3.1.9, minimatch >=11.0.1, glob >=14.0.2, and Zod >=4.6.6; major-version compatibility review is required before broad upgrades.
- PR #32 run `41414529361` was canceled after unit tests and before source validation, audit and build completed. Do not count it as a pass. The 23 October candidate audit pass is superseded for current release readiness by the latest failing audit. Keep issue #26 open; never bypass the gate.

### Railway, telemetry, storage and workflows
- Direct Railway environment/service inventory, environment status, deployment history, deployment diagnosis, build/deploy logs, HTTP request counts, 5xx rate and latency calls all returned `User input required` in this non-interactive run. No fresh direct API/PostgreSQL/Redis service state, active API commit, Railway logs, current 5xx rate, p95/p99 latency, volume contents, or backup state is claimed.
- Proxy health reports PostgreSQL and Redis ready, but that does not independently verify those services. The 2026-10-13 baseline of 169/6,909 5xx remains unresolved as a recovery claim.
- Missing reel-media `ENOENT` remains unresolved. No read-only media-volume inventory or missing-object byte verification was obtained. No media rows, files, volumes, credentials, deployments, runtime variables, production data, or domain assignments were changed.
- Authenticated post/reel publishing, media upload/playback, voice-message persistence/playback, and real two-device calls remain unverified end to end. No connected support inbox was accessible in this run; no complaints were reviewed and no customer replies were sent.

### Release decision and next actions
- **HOLD.** Do not promote the preview, move `notsipbook.vercel.app`, or retire the old project.
- Restore authorized Railway read access; inspect the API service behind the hardcoded proxy hostname, source revision, deployment failure and rollback path. Deploy the sanitized backend only after confirming the intended service. Re-test anonymous responses without recording any credential values; revoke/rotate the exposed material and verify authenticated calling.
- Resolve all current production dependency-audit findings through dependency-path review and tested compatible upgrades. Require a passing audit on the exact release candidate, followed by production build and workflow tests.
- Inspect media storage read-only and investigate recovery of the missing reel. Verify login/session, posts/reels, uploads/playback, voice and two-device calls with synthetic accounts/media.
- Only after those gates pass, promote the verified Vercel candidate, move the canonical domain, repeat canonical-host smoke tests, and then provide the old-project deletion confirmation link for founder action.
- No continuous or ten-minute monitoring is claimed; this is a point-in-time inspection.


## Fresh operations verification — 2026-11-02 09:27 UTC (11:27 Kigali)

### Vercel state
- New project `prj_1Wnhts9DBP1p6B3w0Z9AKTKXKu8r`: latest project pointer `dpl_AfJ14rDN7r7MvdbpbAhWwoqHC4Ft` is CANCELED. The latest READY deployment is preview `dpl_AkUrdDXMLKrLWebnMBAo3dWQmtym` at `notsipbook-3094i1eve-notsipbook.vercel.app`, commit `ebd09b9d16e5325cbc043e7bb4221c18a33baa30`, target `null`. Project metadata still reports `live:false`; do not treat the READY preview as production.
- Old project `prj_fzh2A7ryiLpZEBShMoUXfV7eOWZq` still owns `notsipbook.vercel.app`; latest deployment `dpl_B1VfNbAZRAuzvVWCNZGQoPqTsfrr` is READY with target `production`. No domain was moved or modified.

### Fresh anonymous session response — security hold reaffirmed
- A fresh anonymous GET to `/api/v1/auth/session` on both the READY preview and canonical hostname returned `authenticated:false`, six ICE-server entries, five entries with non-empty `username` fields, five with non-empty `credential` fields, and one with a non-empty `credentialType` field.
- **No credential values were recorded, copied, or committed.** The anonymous response still serializes non-empty TURN authentication fields; treat this as exposed material.
- Read-only main-branch inspection confirms `backend/src/lib/webrtc.ts` strips ICE authentication fields when `userId` is absent, and `backend/src/modules/auth/routes.ts` calls `buildRuntimeConfig()` without user/session arguments on the unauthenticated route. `next.config.mjs` still hardcodes the API proxy origin to `https://notsipbook-api-production-871f.up.railway.app`.
- The served API response therefore contradicts the checked-in anonymous-session path. The actual Railway service/revision behind the proxy remains unverified; do not assume the source fix is serving this endpoint.

### Access and connected publishing accounts
- Railway `whoami`, project list and service inventory calls again returned `User input required` in this non-interactive run. No direct Railway service state, active backend revision, deployment diagnosis, or logs are claimed.
- vidIQ read-only account check returned zero connected YouTube channels and zero connected Instagram accounts. Facebook publishing is not available through a connected connector. No content was published or scheduled.

### Release decision
- **HOLD.** Do not promote the preview, move the canonical alias, or delete the old project.
- Restore authorized Railway read access; inspect the service behind the hardcoded proxy origin and identify the deployed revision. Correct anonymous response serialization at the serving backend, then verify the anonymous response contains no TURN authentication fields. Revoke/rotate any material exposed by the endpoint and test authenticated TURN plus real two-device calling.
- No application code, runtime variables, credentials, deployment, billing plan, domain, production data, or media was changed in this check.


## Daily production verification — 2026-11-03 08:28 UTC (10:28 Kigali)

### Vercel deployment and HTTP
- New project `prj_1Wnhts9DBP1p6B3w0Z9AKTKXKu8r` remains `live:false`. Its latest project pointer `dpl_AfJ14rDN7r7MvdbpbAhWwoqHC4Ft` is CANCELED. Latest successful preview `dpl_AkUrdDXMLKrLWebnMBAo3dWQmtym` is READY on commit `ebd09b9d16e5325cbc043e7bb4221c18a33baa30`, `target:null`, with only the git-main preview alias. The new project's production-target deployment remains older commit `bf01c86cc91a7132b5232d2c63c824d7be6bb273` (`dpl_5SYUrefvNJbXCsPeQnsh54K2UvCm`).
- Preview `/welcome`, `/login`, `/manifest.webmanifest`, `/api/health`, and `/api/v1/platform/runtime` returned HTTP 200. Temporary hostname `notsipbook-ten.vercel.app` `/welcome` and `/api/health` returned 200. Canonical `notsipbook.vercel.app` `/welcome`, `/login`, `/manifest.webmanifest`, `/api/health`, and `/api/v1/auth/session` returned 200 through the old account connection. Health payloads report API ok, database ready, Redis ready with SET probe, and TURN configured; these are proxy health responses, not direct Railway service verification.
- New project's domain inventory contains `notsipbook-ten.vercel.app`; its alias currently targets the older production deployment `dpl_5SYUrefvNJbXCsPeQnsh54K2UvCm`, not the READY preview. The canonical alias is still owned by old project `prj_fzh2A7ryiLpZEBShMoUXfV7eOWZq`, deployment `dpl_B1VfNbAZRAuzvVWCNZGQoPqTsfrr` (READY, target production). The new team returns no canonical alias. No domain or alias was changed.
- Vercel runtime-error aggregation found no grouped errors on either project for the selected 24-hour window; both projects returned no error/warning/fatal runtime log records for the selected 30-minute window. These are bounded provider observations, not proof of zero backend errors.
- Fresh preview HTML still disables browser zoom using `maximum-scale=1, user-scalable=no`; canonical and temporary welcome/login pages show the same restriction. Keep issue #31 open.

### Anonymous TURN exposure — reproduced
- Fresh cache-MISS anonymous GET `/api/v1/auth/session` on the READY preview and canonical hostname returned HTTP 200 with `authenticated:false`, six ICE entries, five with non-empty `username` and five with non-empty `credential`; one also had non-empty `credentialType`. A privacy-safe parser inspected only counts/booleans; no values were printed, copied, retained, or committed. Treat the currently returned material as compromised.
- Main source still has `backend/src/lib/webrtc.ts` stripping credentials when no user ID is supplied; `backend/src/modules/auth/routes.ts` calls `buildRuntimeConfig()` on the anonymous path. `next.config.mjs` still hardcodes the Railway API proxy origin to `https://notsipbook-api-production-871f.up.railway.app`. The new Vercel project also has `API_PROXY_ORIGIN` variables for preview/development and production. A privacy-safe in-memory format check found that neither stored value parses as an absolute URL (preview/development value is 35 characters; production value is 1,120 characters); values were not printed or retained. The source currently ignores these variables, so they do not alter the live proxy. Treat this as a configuration anomaly: do not switch the proxy to these values until they are corrected and verified. The live response still contradicts the intended helper; identify the actual serving Railway deployment and proxy path before changing either.

### GitHub CI and dependency audit
- Current `main` remains `34bc08d3416959dc738336fa5fcbb58c3c5aab29`. Its combined status reports `NotsipBook - NotsipBook-api` as FAILURE, linking to Railway deployment `a860aab3-2af4-4e64-8366-b4d3c59094e7`. Main CI run `40652552835` also failed at the production dependency audit.
- PR #32 head `d2d3c79177b1e9f627fb36190eca3009aca1f81c`, run `41421472559`, and PR #33 head `434d7369e186c627ecaefc777f1dc99514601c8f`, run `41421641360`, both completed with failure at Production dependency audit. On PR #32, install, Prisma generation, migrations, unit tests and source validation passed; production build was skipped after audit failure.
- The exact PR #32 audit log reports 7 findings: 1 high (Zod <4.6.6), 4 moderate (fast-uri <3.1.9 twice, minimatch <11.0.1, glob <=14.0.1), and 2 low (fast-uri). The lockfile resolves Zod 3.25.76, fast-uri 3.1.8, glob 13.0.6 and minimatch 10.2.4. Zod/glob/minimatch patched releases cross major versions and need compatibility review; no blanket override or audit bypass. Keep issue #26 open.

### Railway, 5xx/latency, media and workflows
- Railway project/service/environment/status/log/metrics calls still return `User input required` in this non-interactive run. Direct API/PostgreSQL/Redis state, live API commit, failed deployment diagnosis, recent Railway error logs, current 5xx rate, p95/p99 latency, and volume contents remain unavailable. The proxied health response is not a substitute for direct service verification.
- The 2026-10-13 169/6,909 5xx baseline remains unresolved as a recovery claim. Missing reel-media `ENOENT` remains unresolved; no read-only volume inspection or missing-object byte verification was possible. No media rows, files, volumes, or production data were changed.
- Runtime feature configuration reports `social.posts`, `social.reels`, `messaging.voice`, `calls.voice`, and `calls.video` enabled, with maintenance mode off; this is configuration only, not end-to-end proof. Authenticated posts/reels, media upload/playback, voice-message persistence/playback, and real two-device calls remain unverified. Gmail complaint search required interactive input; no support inbox triage or customer reply was performed.
- Vercel billing charges returned `costs_not_found` for the new team, and Railway billing/resource usage could not be inspected. No zero-cost conclusion is justified.

### Release decision
- **HOLD.** Do not promote the preview, reassign `notsipbook.vercel.app`, or retire the old project. First restore authorized Railway access, identify and fix the serving API revision, sanitize anonymous ICE responses, revoke/rotate exposed TURN material, resolve the current audit findings on the exact release candidate, inspect media storage read-only, and pass authenticated core-workflow smoke tests.
- No production deployment, secret/runtime-variable change, media/volume/data change, domain assignment, billing action, or customer message occurred in this check. No continuous or ten-minute monitoring is claimed.



## Daily growth desk and provider verification — 2026-11-03 11:26 Kigali

### Vercel inventory (read-only)
- New account project `notsipbook` (`prj_1Wnhts9DBP1p6B3w0Z9AKTKXKu8r`) still reports `live: false`.
- Project latest-deployment pointer is canceled deployment `dpl_AfJ14rDN7r7MvdbpbAhWwoqHC4Ft` (`target: null`). The latest READY deployment is preview `dpl_AkUrdDXMLKrLWebnMBAo3dWQmtym`, also `target: null`, on main commit `ebd09b9d16e5325cbc043e7bb4221c18a33baa30`.
- The current production-target deployment remains `dpl_5SYUrefvNJbXCsPeQnsh54K2UvCm` on older commit `bf01c86cc91a7132b5232d2c63c824d7be6bb273`.
- The new project's project-domain API returned only verified custom domain `notsipbook-ten.vercel.app`; the project summary also lists automatic deployment aliases. Canonical `notsipbook.vercel.app` is not attached to the new project.
- Old project `prj_fzh2A7ryiLpZEBShMoUXfV7eOWZq` still has verified canonical `notsipbook.vercel.app`; its latest deployment `dpl_B1VfNbAZRAuzvVWCNZGQoPqTsfrr` is READY with production target, while the project metadata itself reports `live: false`. No alias was changed.
- Preview error/fatal runtime-log query for the 30 minutes ending 2026-11-03 09:28 UTC returned no matching records. This is a narrow log sample, not evidence of no faults. No production runtime-log result or fresh anonymous endpoint request was obtained in this run.
- The last documented live anonymous-session check (2026-11-02, approximately 11:27 Kigali) still found non-empty TURN authentication fields on five of six ICE entries on preview and canonical hostnames, with `authenticated: false`. Values were not retained. Keep issue [#26](https://github.com/notsip9/NotsipBook/issues/26) open and treat the exposed material as compromised until the serving backend is identified, corrected, and reverified.

### Railway and CI
- Railway `list_projects`, environment status, deployment logs, and deployment diagnosis all returned `User input required` in this non-interactive run. No fresh direct Railway service/database/Redis health, deployment revision, logs, HTTP metrics, or media-volume integrity is claimed.
- GitHub combined status for main commit `34bc08d3416959dc738336fa5fcbb58c3c5aab29` reports the Railway `NotsipBook-api` check as FAILURE. The underlying failure cause remains unknown.
- PR #32 CI run [41604442381](https://github.com/notsip9/NotsipBook/actions/runs/41604442381) failed at Production dependency audit; PR #33 CI run [41421641360](https://github.com/notsip9/NotsipBook/actions/runs/41421641360) failed at the same step. In both runs install, Prisma generation, migrations, unit tests, and source validation passed; production build was skipped.
- Both audit logs report seven production advisories: one high (Zod 3.25.76, vulnerable below 4.6.6), four moderate (fast-uri, minimatch, glob), and two low (fast-uri). Do not bypass the audit gate.
- No GitHub Actions workflow run was returned for main commit in the current lookup; its combined status failure is the Railway service check above.

### Growth publishing connections
- Fresh vidIQ checks returned zero connected YouTube channels and zero connected Instagram accounts. No Facebook/Meta publishing connector is available in the connected tools surfaced for this run. Nothing was published or scheduled.

### Release decision
- **HOLD.** Do not promote the preview, move `notsipbook.vercel.app`, delete the old Vercel project, alter Railway configuration, rotate secrets, mutate media/data, or spend on hosting until the actual serving backend is identified, anonymous ICE responses are sanitized, exposed TURN material is revoked/rotated, the production audit passes, and authenticated critical workflows are tested.
- No production deployment, secret/runtime-variable change, media/volume/data mutation, domain assignment, billing action, external outreach, or publication occurred in this run. This is a point-in-time check, not continuous monitoring.

## Daily production check — 2026-11-04 10:06 Kigali

### Vercel project and deployment inventory (read-only)
- Authenticated against the specified `notsip9@gmail.com` team. New project `prj_1Wnhts9DBP1p6B3w0Z9AKTKXKu8r` still reports `live: false`; its project latest-deployment pointer is canceled deployment `dpl_AfJ14rDN7r7MvdbpbAhWwoqHC4Ft` (`target: null`). Latest READY preview remains `dpl_AkUrdDXMLKrLWebnMBAo3dWQmtym`, commit `ebd09b9d16e5325cbc043e7bb4221c18a33baa30`, `target: null`.
- The new project's only verified custom project domain returned by the domain inventory is `notsipbook-ten.vercel.app`. Its current production-target deployment is still `dpl_5SYUrefvNJbXCsPeQnsh54K2UvCm` on older commit `bf01c86cc91a7132b5232d2c63c824d7be6bb273`; aliases include the temporary hostname and automatic deployment aliases.
- The old project `prj_fzh2A7ryiLpZEBShMoUXfV7eOWZq` is accessible only through its separate account connection. Its READY production-target deployment `dpl_B1VfNbAZRAuzvVWCNZGQoPqTsfrr` still owns alias `notsipbook.vercel.app`. A direct alias lookup confirms canonical hostname → old project → old production deployment. No domain or alias was changed.
- Comparing preview commit `ebd09b9` with current main HEAD `34bc08d3416959dc738336fa5fcbb58c3c5aab29` shows main is 7 commits ahead, with the only changed file `docs/OPERATIONS_MASTER_STATUS.md`; no application source files differ in that range. The preview is still not a production deployment.
- New-project Vercel aggregated runtime errors returned no clusters for 24h, and its runtime log query returned no records for the 30 minutes ending 2026-11-04 08:09 UTC. These are bounded Vercel observations only; they do not establish Railway 5xx rate or backend health.
- Fresh HTTP requests to public preview/canonical endpoints could not be completed in this run: the web fetcher reported the hostnames inaccessible, and all linked Desktop Commander devices were offline. No new anonymous session response was obtained. The last confirmed exposure remains the 2026-11-02 check recorded in issue #26: anonymous session responses had non-empty ICE authentication fields on 5 of 6 entries. Keep the issue open; do not claim a fresh reproduction today.

### GitHub and release gate
- Current main HEAD remains `34bc08d3416959dc738336fa5fcbb58c3c5aab29` (operations-documentation-only commit). Its combined status still reports `NotsipBook - NotsipBook-api` as FAILURE, linked to Railway deployment `a860aab3-2af4-4e64-8366-b4d3c59094e7`.
- PR #25 (anonymous ICE mitigation) remains open, draft, and not mergeable; its PR workflow run `39924781971` failed. The sanitizing helper is present in current main source, but the serving backend has not been independently inspected.
- Latest PR #32 CI run `41611872525` completed with failure at Production dependency audit. Install, Prisma generation/migrations, unit tests, and source validation passed; the audit step failed and production build was skipped. The log reports 7 production advisories: 1 high (Zod), 4 moderate (fast-uri twice, minimatch, glob), and 2 low (fast-uri). Do not bypass the audit gate.
- Railway service inventory, environment status, deployment history, logs, HTTP request counts, resource metrics, and media-volume inventory all remain blocked by `User input required` in this non-interactive run. API/PostgreSQL/Redis direct health, current 5xx rate, p95/p99 latency, and current ENOENT persistence therefore remain unverified.
- Historical 2026-10-13 baseline of 169/6,909 5xx and the missing reel-media ENOENT incident remain unresolved as recovery claims. No production media rows, files, volumes, or data were deleted or modified.

### Decision
**HOLD.** Keep the canonical domain on the old project and keep the old project intact. Do not promote the preview, rotate TURN material, change Railway/Vercel runtime configuration, or run production workflow tests until authorized Railway access and a safe test path are available. The release gates remain: identify and sanitize the serving backend; revoke/rotate exposed TURN material after sanitization; pass the dependency audit and build on the exact candidate; verify Railway services and media storage read-only; pass authenticated posts/reels/media/voice/two-device calls; then promote, move the canonical alias, repeat smoke tests, and only afterward provide the founder deletion-confirmation link. No production changes, secret changes, data/media/volume mutations, billing actions, or external customer replies occurred in this run. This is a point-in-time check, not continuous monitoring.


## Daily check — 2026-11-04 11:44 Kigali

### Vercel / deployment inventory (read-only)
- New project `prj_1Wnhts9DBP1p6B3w0Z9AKTKXKu8r` on the `notsip9@gmail.com` team still reports `live: false`. Its latest-project pointer is canceled deployment `dpl_AfJ14rDN7r7MvdbpbAhWwoqHC4Ft`; the latest READY preview remains `dpl_AkUrdDXMLKrLWebnMBAo3dWQmtym` on commit `ebd09b9d16e5325cbc043e7bb4221c18a33baa30`, `target: null`. The current production-target deployment is still older `dpl_5SYUrefvNJbXCsPeQnsh54K2UvCm` on `bf01c86cc91a7132b5232d2c63c824d7be6bb273`.
- New project domain inventory returned only verified `notsipbook-ten.vercel.app`. Old project `prj_fzh2A7ryiLpZEBShMoUXfV7eOWZq`, accessible through the separate account connection, still has verified `notsipbook.vercel.app` and latest production-target deployment `dpl_B1VfNbAZRAuzvVWCNZGQoPqTsfrr` in READY state. Both project metadata objects report `live: false`; do not infer production health from the READY deployment alone.
- No domain, deployment, project, billing plan, or environment configuration was changed.

### Railway access
- Fresh `list_projects` returned `User input required` in this non-interactive run. No fresh Railway project/service/environment/deployment/log/metrics state is available. Continue to treat Railway API/PostgreSQL/Redis health and the API failure root cause as unverified; do not repeat the interactive-blocked calls in this run.

### GitHub Actions — latest documentation PR runs
- PR #32 run [41797728356](https://github.com/notsip9/NotsipBook/actions/runs/41797728356), run 208, completed **failure**. Install, Prisma generation/migrations, unit tests, and source validation passed; Production dependency audit failed; Production build was skipped.
- PR #33 run [41611878611](https://github.com/notsip9/NotsipBook/actions/runs/41611878611), run 207, completed **failure** at the same step.
- Both logs show seven production advisories: one high (Zod 3.25.76; vulnerable below 4.6.6), four moderate (fast-uri twice, minimatch, glob), and two low (fast-uri twice). The audit gate must not be bypassed. The two PR heads remain draft/unmerged; the latest workflow runs are failures, not pending.

### Publishing connections
- Fresh vidIQ YouTube account check authenticated as `danpistondedieu@gmail.com` and returned zero connected channels.
- Fresh vidIQ Instagram account check returned zero connected accounts.
- No Facebook/Meta publishing connector is exposed in the connected tools inspected. Do not treat Facebook as connected or propose publishing there until verified.
- No content was published or scheduled.

### Security evidence boundary
- No fresh anonymous session request was made in this run. The latest recorded live reproduction remains the 2026-11-02 check described above: unauthenticated session responses exposed non-empty TURN authentication fields on five of six ICE entries; no credential values were retained. Keep issue #26 and the release hold open. Do not claim a fresh reproduction on 4 November.

### Release decision
- **HOLD.** Do not promote preview, move canonical hostname, delete old project, change Railway/Vercel configuration, rotate secrets, mutate media/data/volumes, or spend on hosting. Required gates remain: regain authorized Railway reads; identify and sanitize the actual serving backend; verify anonymous ICE responses contain no authentication fields; then revoke/rotate exposed TURN material; pass production dependency audit and build on the exact candidate; verify API/database/Redis and media storage; pass authenticated posts/reels/media/voice/two-device call workflows; only then consider canonical cutover and old-project retirement.
- No production code, deployment, secrets, media, data, volume, domain, billing, outreach, hiring, payment, advertising, or publication action occurred. This is a point-in-time check, not continuous monitoring.


### CI follow-up — 2026-11-04 (same review run)
- PR #32 latest run [41809927132](https://github.com/notsip9/NotsipBook/actions/runs/41809927132), run 209, completed **failure** at Production dependency audit. Install, Prisma generation/migrations, unit tests and source validation passed; production build skipped. This confirms the audit gate is still failing on the latest PR #32 head.
- PR #33 latest previously completed run remains #207 / [41611878611](https://github.com/notsip9/NotsipBook/actions/runs/41611878611), which failed at the same audit step. No PR-triggered workflow run was returned for its newest documentation-only head `6ac35304d193d1751bd6c0c1b7952bcece4c18ac`.
- GitHub currently reports PR #33 `mergeable: false`; the connector did not expose a mergeability reason. Leave it draft/unmerged; do not infer or force a conflict resolution.
- PR #32 remains open/draft and GitHub reports `mergeable: true`; its CI failure still blocks any production release claim.


## Daily production check — 2026-11-05 07:47 UTC (09:47 Kigali)

### Vercel deployment and canonical-domain state (read-only)
- Authenticated to the specified new project under the `notsip9@gmail.com` account. New project `prj_1Wnhts9DBP1p6B3w0Z9AKTKXKu8r` reports `live:false`. Latest project pointer `dpl_AfJ14rDN7r7MvdbpbAhWwoqHC4Ft` is CANCELED. Latest READY preview is `dpl_AkUrdDXMLKrLWebnMBAo3dWQmtym`, commit `ebd09b9d16e5325cbc043e7bb4221c18a33baa30`, target `null`, alias `notsipbook-git-main-notsipbook.vercel.app`. It is not production.
- New-project alias inventory shows `notsipbook-ten.vercel.app` and `notsipbook-notsipbook.vercel.app` still target older production deployment `dpl_5SYUrefvNJbXCsPeQnsh54K2UvCm` on `bf01c86cc91a7132b5232d2c63c824d7be6bb273`; the verified project-domain inventory contains only `notsipbook-ten.vercel.app`.
- Old project `prj_fzh2A7ryiLpZEBShMoUXfV7eOWZq` is under the separate `danpistondedieumuhanuzi@gmail.com` Vercel account/team. Its verified project-domain record still owns `notsipbook.vercel.app`; its latest deployment `dpl_B1VfNbAZRAuzvVWCNZGQoPqTsfrr` is READY with target `production`. Canonical welcome and API health were fetched successfully through that account. No alias/domain changed.
- Fresh HTTP checks: preview `/welcome`, `/login`, `/manifest.webmanifest`, `/api/v1/platform/runtime`, and `/api/health` returned 200. Canonical `/welcome` and `/api/health` returned 200. Both preview and canonical proxied health bodies report API `ok`, PostgreSQL `ready`, Redis `ready`, and TURN configured; these are proxy health responses, not direct Railway service verification.
- New and old Vercel projects each returned no aggregated runtime-error clusters in the selected 24-hour window and no error/warning/fatal runtime log entries in the selected 30-minute window. These are bounded Vercel observations only.

### Anonymous TURN authentication exposure — freshly reproduced
- Fresh cache-MISS anonymous GETs to `/api/v1/auth/session` on both the READY preview and canonical hostname returned HTTP 200 with `authenticated:false`, six ICE-server entries, five entries with non-empty `username` and `credential`, and one entry with non-empty `credentialType`.
- A privacy-safe parser recorded only counts/booleans. No credential values were printed, copied, retained, or committed. Treat the currently served material as exposed.
- Read-only `main` source inspection: `backend/src/lib/webrtc.ts` strips ICE authentication fields when `userId` is absent; `backend/src/modules/auth/routes.ts` anonymous session path calls `buildRuntimeConfig()` without a user. `next.config.mjs` still hardcodes the Railway API proxy hostname `notsipbook-api-production-871f.up.railway.app`.
- PR #27 is merged as `ebd09b9d16e5325cbc043e7bb4221c18a33baa30`; its exact-head CI run `39926363699` passed. Despite the checked-in helper and merged candidate, the live response still contains non-empty auth fields. This points to a serving-backend/proxy revision discrepancy, but the actual Railway deployment source/revision is not verified; do not assume a root cause or change proxy/runtime configuration blindly.
- Keep issue #26 open. Sanitize the actual serving backend first, re-test anonymous responses, then revoke/rotate any material still exposed and verify authenticated TURN plus real two-device calls.

### GitHub release gate and audit
- Current `main` HEAD remains `34bc08d3416959dc738336fa5fcbb58c3c5aab29`; its combined status reports `NotsipBook - NotsipBook-api` FAILURE, linking to Railway deployment `a860aab3-2af4-4e64-8366-b4d3c59094e7`.
- PR #32 remains open, draft, unmerged and currently reports `mergeable:false`; head `a7c4c39fe40f7434ddc7b9f9efdc1bc0a4aa3184`. Latest available PR #32 run #209 / `41809927132` (2026-11-04) completed FAILURE at Production dependency audit. Install, Prisma generation/migrations, unit tests and source validation passed; production build was skipped. The audit log reports 7 findings: 1 high, 4 moderate and 2 low, including Zod, fast-uri, minimatch and glob. No audit bypass; keep issue #26 open until a passing audit and build on the exact release candidate.
- PR #27 exact-head CI success is historical and does not clear today's live security incident or later audit findings.

### Railway, reliability, media and product workflows
- Railway `whoami`, production environment inventory/status, deployment history and API service description again returned `User input required` in this non-interactive run. Direct API/PostgreSQL/Redis state, serving API commit, failed-deployment diagnosis, Railway error logs, current 5xx rate, p95/p99 latency and persistent-volume contents remain unavailable.
- The proxied health response is HTTP 200 and reports PostgreSQL/Redis ready, but it is not independent Railway verification. The historical 2026-10-13 baseline of 169/6,909 5xx remains unresolved as a recovery claim.
- Missing reel-media `ENOENT` remains unresolved; no read-only media-volume inspection or missing-object byte verification was possible. No media rows, files, volumes or production data were changed.
- The proxied `/api/v1/platform/runtime` response reports maintenance disabled and all returned core flags/modules enabled, including `social.posts`, `social.reels`, `social.statuses`, `messaging.attachments`, `messaging.voice`, `calls.voice`, `calls.video`, `account.registration`, `communities`, and the `media` module. This is configuration only. Authenticated posts/reels, media upload/playback, voice persistence/playback and real two-device calls remain unverified.
- Preview `/welcome` and `/login` plus canonical `/welcome` HTML still declare `maximum-scale=1, user-scalable=no`; mobile browser zoom remains disabled. Keep issue #31 open as lower priority than issue #26.
- Vercel billing-charge queries for both teams returned `costs_not_found`; this does not establish zero spend. Gmail support search returned `User input required`; no complaints were reviewed and no customer replies were sent.

### Release decision
**HOLD.** Do not promote the preview, move `notsipbook.vercel.app`, alter the proxy, rotate TURN material before the serving backend is sanitized, modify media/storage, or retire the old project. Restore authorized Railway reads, identify and correct the serving API, verify anonymous ICE URLs-only output, rotate exposed material, pass the current dependency audit and production build, inspect media storage read-only, and pass authenticated critical workflow tests before canonical cutover. Founder confirmation remains required before old-project deletion.

No production deployment, Vercel/Railway configuration change, credential change, media/volume/data mutation, domain reassignment, billing action or external customer reply occurred in this check. This is a point-in-time inspection, not continuous monitoring.


## Daily production check — 2026-11-05 12:11 Kigali (growth desk run)

### Vercel deployment and domain inventory (read-only)
- New project `prj_1Wnhts9DBP1p6B3w0Z9AKTKXKu8r` under the `notsip9@gmail.com` team still reports `live:false`. Latest project pointer `dpl_AfJ14rDN7r7MvdbpbAhWwoqHC4Ft` is CANCELED. Latest READY deployment is preview `dpl_AkUrdDXMLKrLWebnMBAo3dWQmtym` on commit `ebd09b9d16e5325cbc043e7bb4221c18a33baa30`, `target:null`; it is not production.
- The new project's verified project-domain inventory returned `notsipbook-ten.vercel.app`. The production-target deployment remains `dpl_5SYUrefvNJbXCsPeQnsh54K2UvCm` on older commit `bf01c86cc91a7132b5232d2c63c824d7be6bb273`.
- Old project `prj_fzh2A7ryiLpZEBShMoUXfV7eOWZq`, accessed through its separate account connection, still owns verified `notsipbook.vercel.app`; its latest production-target deployment `dpl_B1VfNbAZRAuzvVWCNZGQoPqTsfrr` is READY. No alias, domain, deployment, or project was changed.
- Vercel runtime-error aggregation returned no clusters in the selected 24-hour window for either project. Error/warning/fatal runtime-log queries returned no records in the selected 30-minute windows. These are bounded Vercel observations only; they do not establish Railway health, clean application workflows, or zero errors outside those windows.

### Railway access
- `list_services`, `describe_environment`, `get_status`, and `environment_status` for the known production project/environment each returned `User input required` because this run is non-interactive. No fresh direct API/PostgreSQL/Redis status, active deployment source, Railway logs, metrics, HTTP 5xx rate, p95/p99 latency, or volume/media inventory is claimed.

### GitHub and CI
- Main remains `34bc08d3416959dc738336fa5fcbb58c3c5aab29`; its combined status is FAILURE for `NotsipBook - NotsipBook-api`, linked to Railway deployment `a860aab3-2af4-4e64-8366-b4d3c59094e7`.
- PR #32 remains open/draft at head `ea29ce5332f99a47cb31576e7ee45ed8b117f2ba`; PR #33 remains open/draft at head `6ac35304d193d1751bd6c0c1b7952bcece4c18ac`. GitHub currently reports mergeability as unknown/null for both; do not describe either as mergeable or conflicted based on this response.
- Latest visible CI run #211 belongs to PR #33 but ran on an earlier branch head `f83d5f462c120771a166a87cda8d551abe0a5b28`; it failed at Production dependency audit and skipped Production build. No check runs were returned for current PR #32 head `ea29ce5` or PR #33 head `6ac3530`. The latest previously recorded PR #32 run #209 failed at the same audit step on an older head. There is no verified green CI result for either current documentation head.
- Issue #26 remains open. The latest confirmed live reproduction in the master record is the 2026-11-05 07:47 UTC (09:47 Kigali) anonymous session check, where five of six ICE entries had non-empty TURN authentication fields. No new anonymous session request was made in this growth run; do not claim a fresh reproduction at 12:11.

### Release decision
**HOLD.** Do not promote the preview, move `notsipbook.vercel.app`, retire the old project, change the API proxy, rotate credentials before the serving backend is sanitized, modify production media/storage, or bypass the dependency audit. Restore authorized Railway reads; identify and sanitize the serving API; verify anonymous ICE URLs-only output; revoke/rotate exposed material after sanitization; pass audit/build on the exact candidate; inspect media storage read-only; and pass authenticated critical workflow tests before canonical cutover. Founder confirmation remains required before old-project deletion.

No production deployment, configuration, credential, data, media, volume, domain, billing, outreach, hiring, payment, advertising, or publication action occurred in this check. This is a point-in-time inspection, not continuous monitoring.


## Daily production and growth-desk check — 2026-11-05 12:43 Kigali

### Vercel read-only inventory
- Re-read both known Vercel projects and their deployment/domain inventory. The new project `prj_1Wnhts9DBP1p6B3w0Z9AKTKXKu8r` still reports `live:false`; its latest project deployment pointer is CANCELED, while its latest READY deployment is the preview on commit `ebd09b9d16e5325cbc043e7bb4221c18a33baa30` with no production target. Its project-domain inventory contains `notsipbook-ten.vercel.app`.
- The old project `prj_fzh2A7ryiLpZEBShMoUXfV7eOWZq` still owns `notsipbook.vercel.app`; its latest production-target deployment remains READY on older commit `bf01c86cc91a7132b5232d2c63c824d7be6bb273`. No domain, alias, deployment, project or setting was changed.
- Vercel runtime-error aggregation returned no errors in the selected 24-hour window for either project. This is a bounded provider observation only; it does not verify app workflows, Railway health, database health, or absence of errors outside the window.
- `get_team` returned team identity only; current billing-plan metadata was not exposed. The last confirmed Hobby-plan evidence remains the 2026-10-31 check; do not claim a fresh plan verification.

### Railway, GitHub and CI
- Railway `environment_status` for the known production project/environment again returned `User input required` in this non-interactive run. No fresh Railway deployment, service, PostgreSQL, Redis, logs, metrics, volume or media health is claimed.
- GitHub main commit `34bc08d3416959dc738336fa5fcbb58c3c5aab29` still has combined status FAILURE for `NotsipBook - NotsipBook-api`, linked to Railway deployment `a860aab3-2af4-4e64-8366-b4d3c59094e7`.
- PR #32 and PR #33 remain open and draft; GitHub reported both mergeable at this check. Their current head combined-status and workflow-run queries returned no check entries, so there is no verified green CI result for either current documentation head.
- The latest confirmed anonymous-session exposure in this record remains the 2026-11-05 07:47 UTC (09:47 Kigali) reproduction, where five of six ICE entries had non-empty TURN authentication fields. No new anonymous session request was made at 12:43; do not describe this as a fresh reproduction.

### Release decision
**HOLD.** Do not promote the preview, move `notsipbook.vercel.app`, retire the old project, alter the API proxy, rotate credentials before the serving backend is sanitized, modify production media/storage, or bypass the dependency audit. Restore authorized Railway reads; identify and sanitize the serving API; verify anonymous ICE URLs-only output; revoke/rotate exposed material after sanitization; pass audit/build on the exact candidate; inspect media storage read-only; and pass authenticated critical workflow tests before canonical cutover. Founder confirmation remains required before old-project deletion.

No production deployment, configuration, credential, data, media, volume, domain, billing, outreach, hiring, payment, advertising or publication action occurred in this check. This is a point-in-time inspection, not continuous monitoring.


### CI follow-up after documentation commits — 2026-11-05 12:54 Kigali
- PR #32 head `083847434bc0509c1fb6a239d6b8d291720eaa1a` triggered CI run #212; it was IN_PROGRESS at the last check. Its combined commit-status endpoint returned no status entries.
- PR #33 final head `25fe10017a82a9bf81d86bf504219e834fe52a3b` had no workflow run returned yet. The immediately preceding PR #33 head triggered run #213, which was IN_PROGRESS before the final CPHIA timing note commit. The final head's combined status returned no entries.
- GitHub reports PR #32 and PR #33 open, draft, and mergeable at the latest PR-list check. No passing CI result is claimed; do not merge until required checks complete and the documentation is reviewed.


### Final CI snapshot after latest PR commits — 2026-11-05 12:57 Kigali
- PR #32 current head `493a8f76cdb3ce393965ed1aee5a609321b6838f`: CI run #215 IN_PROGRESS.
- PR #33 current head `5c03c048a6ff7501da6388720f16f838dffcd5b5`: CI run #216 PENDING.
- Combined commit-status endpoints returned no status entries for either current head. Both PRs remain open/draft and GitHub reports mergeable; no green check is claimed.


### CI head correction — 2026-11-05 12:58 Kigali
The preceding CI snapshot's PR #32 run #215 was for the prior head `493a8f76cdb3ce393965ed1aee5a609321b6838f`. The subsequent master-status documentation commit moved PR #32 to head `32abdf999bf874202454a08f6d818375c1334793`; no workflow run had been returned for that final head at the 12:58 check. PR #33 remains at `5c03c048a6ff7501da6388720f16f838dffcd5b5` with CI run #216 IN_PROGRESS. Neither current head has a verified green combined status.


### Final documentation PR head/CI attribution — 2026-11-05
- PR #32 remains at head `2978298288d3b3952a4e8a18131100187a884c97`; no workflow run was returned for that head at the final check.
- PR #33 was subsequently updated with the MIT Solve application-integrity safeguards and is now at head `34830825a1c9374f52b19188b4c953b8c9928b19`; no workflow run was returned for that latest head. CI run #216 IN_PROGRESS belonged to the immediately preceding PR #33 head `5c03c048a6ff7501da6388720f16f838dffcd5b5`, not the current head.
- Both PRs remain open, draft and mergeable. Current-head combined status queries returned no entries. No passing check is claimed; review and required CI remain outstanding.


**Snapshot caveat:** The preceding PR-head SHAs are historical because this master-status documentation update itself advances PR #32. Treat the GitHub PR page as the live source for the current head and CI state. At the latest PR-list check both documentation PRs were open/draft/mergeable; no green check was observed. This note does not claim that the latest commit has passed CI.


## Daily production health — 2026-11-06 10:14 Kigali (fresh Vercel/GitHub checks; Railway blocked)

### Canonical domain ownership changed — but release is not ready
- New-project exact domain lookup confirms `notsipbook.vercel.app` is verified on project `prj_1Wnhts9DBP1p6B3w0Z9AKTKXKu8r`. `get_alias` maps the canonical alias to that project and READY production deployment `dpl_5SYUrefvNJbXCsPeQnsh54K2UvCm` (commit `bf01c86cc91a7132b5232d2c63c824d7be6bb273`). The old project's project-domain inventory is empty and its exact domain lookup returns 404. The old project's project-summary response still lists the canonical hostname, so treat that field as stale; the exact domain and alias records are the current ownership evidence.
- The old project still exists and has a READY production deployment `dpl_B1VfNbAZRAuzvVWCNZGQoPqTsfrr`; it has not been deleted. Do not delete it yet.
- New project metadata still reports `live:false` and latest pointer `dpl_AfJ14rDN7r7MvdbpbAhWwoqHC4Ft` CANCELED. Its latest successful preview is `dpl_AkUrdDXMLKrLWebnMBAo3dWQmtym`, READY on `ebd09b9d16e5325cbc043e7bb4221c18a33baa30`, `target:null`. Canonical alias currently points to the older production-target deployment `bf01c86`, not this preview.
- GitHub main HEAD is `3f3ee68b24549a32b362d3bc7ba434a299c3c787`. It is 30 commits ahead of preview commit `ebd09b9` and 50 commits ahead of canonical production commit `bf01c86`; the diffs include application code and lock/workflow changes, not just documentation. Do not promote the stale preview or describe the canonical cutover as a current-main deployment.

### Fresh HTTP and anonymous-session verification — 2026-11-06
- Canonical `/welcome`, `/login`, `/manifest.webmanifest`, `/api/health`, `/api/v1/platform/runtime`, and `/api/v1/auth/session` returned HTTP 200. Preview `/login`, manifest, health, runtime, and anonymous session also returned HTTP 200.
- Proxied health reports API `ok`, PostgreSQL `ready`, and Redis `ready` with a SET probe. This is through Vercel's API proxy, not direct Railway service verification. Runtime reports maintenance disabled.
- Fresh privacy-safe anonymous session checks on both canonical and preview returned `authenticated:false`, six ICE entries, five with non-empty username and credential fields, and one with a non-empty credential-type field. No values were printed, copied, retained, or committed. **TURN authentication exposure remains active.** Keep issue #26 open; identify/sanitize the actual serving backend, verify URL-only anonymous ICE output, then revoke/rotate exposed material and verify authenticated two-device calls.
- Both canonical and preview login HTML still use viewport `maximum-scale=1, user-scalable=no`; mobile browser zoom remains disabled. Keep issue #31 open.
- Vercel runtime-error aggregation returned “No runtime errors found” for the selected 24-hour window. The selected 30-minute error/fatal runtime-log query returned “No logs found.” These bounded Vercel observations do not establish Railway health or end-to-end reliability.

### GitHub release gate and media incident
- Latest main CI run `42104577012` on `3f3ee68` failed at **Production dependency audit**. Install, Prisma generation/migrations, unit tests, and source validation passed; audit failed with seven findings (1 high Zod, 4 moderate across fast-uri/glob/minimatch, 2 low fast-uri); production build was skipped. Run: https://github.com/notsip9/NotsipBook/actions/runs/42104577012.
- Current `.github/workflows/ci.yml` still runs `pnpm audit --prod` before the production build; the gate remains enforced and was not bypassed. `docs/security/DEPENDENCY_AUDIT_REMEDIATION.md` says no known vulnerabilities, but that statement conflicts with the latest CI result and must be treated as stale until the exact current candidate passes.
- Main commit `332f37608e44a53d7afffc880676809bc0e59963` merged PR #1: missing local-file `ENOENT` is converted to a controlled 404 in `readMediaObjectBuffer`; the storage route also maps `ENOENT` from `headMediaObject` to 404. This mitigates an unhandled 500 path but does **not** restore missing media bytes or prove persistent-volume integrity. The serving Railway revision is unknown, so deployment of this fix is unverified. Keep issue #6 open and inspect storage read-only when Railway access is available.
- Main combined status still reports `NotsipBook - NotsipBook-api` FAILURE, linked to Railway deployment `a860aab3-2af4-4e64-8366-b4d3c59094e7`.

### Railway and production-data limits
- Railway `whoami`, `describe_environment`, and `environment_status` for the supplied production project/environment still return `User input required` in this non-interactive run. Direct API/PostgreSQL/Redis state, active backend revision, deployment diagnosis, Railway logs, 5xx rate, p95/p99 latency, resource metrics, and media-volume contents remain unavailable.
- The historical 2026-10-13 baseline of 169/6,909 5xx remains unresolved as a recovery claim. Missing reel-media bytes remain unverified. No media rows, files, volumes, production data, runtime variables, credentials, deployments, or domain assignments were modified in this run.

### Release decision
**HOLD.** Canonical domain ownership has moved to the new project, but it currently points to the older `bf01c86` production deployment; the successful preview is 30 commits behind current main; the live anonymous TURN exposure persists; the exact current-main audit fails; Railway remains inaccessible; and critical authenticated workflows/storage integrity remain unverified. Do not retire the old Vercel project or provide its deletion link until the current-main candidate is safely deployed, security/audit gates pass, storage is inspected read-only, and authenticated posts/reels/media/voice/two-device calls pass on the canonical host. Founder confirmation remains required before old-project deletion.

No production deployment, credential rotation, configuration change, media/volume/data mutation, billing action, or external customer reply occurred. This is a point-in-time check, not continuous monitoring.


### Support and cost checks — 2026-11-06
- Gmail profile and targeted inbox searches for recent NotsipBook complaints returned `User input required` in this non-interactive run. No support messages were read, no complaints were triaged, and no reply drafts or external replies were created. Do not claim support-inbox coverage.
- Vercel billing-charge queries for both the new and old teams returned `costs_not_found` for 2026-10-07 through 2026-11-07. This does not establish zero spend. Railway billing and resource usage remain unavailable because direct Railway reads require interactive authorization.


## Follow-up provider and CI verification — 2026-11-06 12:17 Kigali

### Vercel account records (read-only)
- Exact project-domain lookup on the new Vercel account reports `notsipbook.vercel.app` verified on new project `prj_1Wnhts9DBP1p6B3w0Z9AKTKXKu8r`; the old project's project-domain inventory is empty.
- The alias list for `dpl_5SYUrefvNJbXCsPeQnsh54K2UvCm` includes `notsipbook.vercel.app`. This is the READY production-target deployment on `bf01c86`, not the READY preview on `ebd09b9`.
- The new project's latest metadata pointer remains CANCELED (`dpl_AfJ14rDN7r7MvdbpbAhWwoqHC4Ft)); the READY preview `dpl_AkUrdDXMLKrLWebnMBAo3dWQmtym` has no production target. No current-main deployment is verified.
- No new HTTP/session request was completed in this follow-up because the Vercel URL-fetch connector rejected the linked account and the public web fetch was unavailable. The 10:14 Kigali session reproduction above remains the latest live response evidence.

### GitHub CI and source state
- Main HEAD at this check: `3f3ee68b24549a32b362d3bc7ba434a299c3c787`; combined commit status still reports `NotsipBook - NotsipBook-api` as FAILURE. No Actions run was returned for this exact main commit.
- PR #32 pre-update head `a8b65e09e2a80cac63599d1a5fd47cec085c70aa`, CI run #246, failed at `pnpm audit --prod`. Install, Prisma generation/migrations, unit tests and source validation passed; production build was skipped. Audit reported 7 production dependency findings: 1 high (Zod), 4 moderate (fast-uri, glob and minimatch advisories), and 2 low (fast-uri).
- PR #33 head `34830825a1c9374f52b19188b4c953b8c9928b19`, CI run #219, also failed at the production dependency audit with the same 7 findings; build was skipped. Neither PR has a verified green CI result.

### Railway access limit
- Railway `whoami`, project listing, `describe_environment` and `environment_status` still return `User input required` in this non-interactive run. Current API/PostgreSQL/Redis runtime health, backend revision, logs and media-volume integrity remain unverified. The GitHub Railway service status is FAILURE; it is not a substitute for direct runtime inspection.

### Release decision
**HOLD.** Canonical domain ownership has moved to the new project, but its alias still serves old commit `bf01c86`; the new READY preview is not production; the anonymous TURN exposure remains unresolved; the current dependency audit fails; and Railway health cannot be refreshed. Do not delete the old project, promote a preview, rotate credentials before the serving backend is sanitized, or change production configuration. Continue with read-only diagnosis and a reviewed exact-main candidate. No production deployment, domain change, credential rotation, billing change, data/media mutation or external outreach occurred in this follow-up.


## Live production verification — 2026-11-07 09:42 Kigali

### Vercel deployment and canonical domain

- New project `prj_1Wnhts9DBP1p6B3w0Z9AKTKXKu8r` now has a READY production-target deployment `dpl_HQaRQjvbwrRKtv7oJsrUTVtzBpkY` on commit `e0a10c01589f3e55aa4a61f49acf9d49c00c85b1` (branch `main`, source repo `notsip9/NotsipBook`). The exact GitHub `main` branch SHA matches this deployment.
- Exact canonical alias lookup confirms `notsipbook.vercel.app` points to that deployment and the new project. The new project's exact project-domain inventory reports the canonical domain verified.
- New project metadata still reports `live:false` despite a READY production-target deployment and verified canonical alias. Treat this as a provider-metadata inconsistency; the exact domain and alias records are the ownership evidence.
- The old project still exists and its latest deployment remains READY. Its exact project-domain inventory is empty, although its project-summary `domains` array still contains a stale `notsipbook.vercel.app` entry. Do not delete the old project until all release gates pass and the founder confirms.

### Fresh canonical HTTP and anonymous-session verification

- Canonical `/` and `/login` returned HTTP 200. The root response is internally matched to `/login`.
- `/api/v1/platform/runtime` returned HTTP 200; maintenance is disabled and the configured posts, reels, statuses, messaging, voice, voice/video calls, registration, wallet, communities, media and operations flags/modules are enabled. Feature flags are configuration evidence, not end-to-end workflow proof.
- `/api/health` returned HTTP 200 with API `ok`, PostgreSQL `ready`, Redis `ready` (SET probe), and TURN configured. This is a Vercel-proxied health result, not a direct Railway service/database/cache inspection.
- A cache-miss anonymous GET to `/api/v1/auth/session` returned HTTP 200 and `authenticated:false`. Its `runtime.webrtcIceServers` contained two entries, each with only the `urls` key; zero entries contained `username`, `credential`, or `credentialType`. The earlier anonymous TURN credential disclosure is therefore **not reproduced on this current canonical session route**. This does not prove the previously exposed TURN secret has been rotated, nor does it verify authenticated TURN or real calls; keep issue #26 open.
- Canonical home/login HTML still declares `maximum-scale=1, user-scalable=no`; mobile browser zoom remains disabled. Keep issue #31 open.
- Vercel runtime-error aggregation reported no clusters in the selected 24-hour window; the selected 30-minute error/fatal runtime-log query returned no entries. These are bounded Vercel observations only.

### GitHub CI and dependency audit

- Current GitHub `main` HEAD is `e0a10c01589f3e55aa4a61f49acf9d49c00c85b1`, matching the new Vercel production deployment.
- The combined commit status reports the `NotsipBook - NotsipBook-api` check as SUCCESS for this SHA. This is a GitHub-reported Railway check, not a substitute for direct Railway runtime inspection.
- GitHub Actions CI run `42243279098` on this exact SHA completed with FAILURE at **Production dependency audit**. Install, Prisma generation, migrations, unit tests and source validation passed; production build was skipped.
- Audit output reports seven findings: one high Zod finding (the installed version in the log is `3.25.76`; patched versions are `>=4.6.6`), four moderate findings involving fast-uri, glob and minimatch, and two low fast-uri findings (patched versions: fast-uri `>=3.1.9`, glob `>=14.0.2`, minimatch `>=11.0.1`). Do not apply a major Zod upgrade or transitive overrides without compatibility analysis and tests. Keep issue #26 open and do not bypass the gate.
- The GitHub branch object reports `protected:false`. A direct read of the branch-protection endpoint returned 403 (not accessible to this integration), so effective repository ruleset enforcement is not fully established. Confirm the intended audit/status requirements through an authorized repository-admin view before relying on the gate to prevent deployments.

### Railway, 5xx, latency and storage limits

- Railway `whoami`, project listing, `describe_environment`, `environment_status`, and deployment listing for the supplied production project/environment still return `User input required` in this non-interactive run.
- Direct Railway API service state, PostgreSQL and Redis state, current serving deployment details, service/build/HTTP logs, request counts, 5xx rate, p95/p99 latency, CPU/memory/disk/network metrics and persistent-volume contents remain unavailable. The GitHub API-service status check is SUCCESS but does not independently verify those runtime details.
- The historical 2026-10-13 baseline of 169/6,909 5xx (about 2.45%) remains unresolved as a recovery claim; no current Railway 5xx or latency rate is available.
- Issue #6 remains open. The merged ENOENT handling change maps missing local media objects to a controlled 404, but it does not restore missing bytes or prove volume/object-store integrity. Inspect storage read-only when Railway access is restored. No media rows, files, volumes or production data were deleted or changed.

### Workflow verification and release decision

- Posts, reels, media upload/playback/range seeking, voice-message persistence/playback, and authenticated two-device voice/video calls have not been end-to-end tested in this run. No authorized disposable production test account was available; no production test accounts or records were created.
- **HOLD on further release promotion and old-project retirement.** The canonical hostname now belongs to the new project and serves the current-main production deployment, and the anonymous session route is URL-only. However, the exact commit's dependency audit fails, its CI production build is skipped, direct Railway health/metrics/logs and storage integrity are unverified, TURN-secret rotation and authenticated calls are unverified, and critical content/media workflows remain untested.
- Do not roll back to the older deployment solely to address the audit failure because the current deployment has the verified anonymous-session mitigation and the older release predates it. Do not promote another candidate until the audit is safely remediated and the exact candidate passes CI.
- No production deployment/configuration change, credential rotation, media/database/volume mutation, billing action or external customer communication occurred. This is a point-in-time check, not continuous monitoring.


### Follow-up — audit-gate enforcement and documentation CI — 2026-11-07 09:52 Kigali

- The current-main Actions run `42243279098` was created at `2026-11-06T15:27:54Z` and completed FAILURE at `15:30:15Z` on commit `e0a10c0`, failing at Production dependency audit and skipping Production build.
- The new Vercel production deployment `dpl_HQaRQjvbwrRKtv7oJsrUTVtzBpkY` was created at `2026-11-06T18:04:27Z` and became READY at `18:05:34Z`, with source `redeploy` and target `production`. It therefore appeared after the same commit's CI audit failure. This is evidence that the current Vercel production path is not proven to enforce the GitHub audit result; it is a release-control gap, not proof of who initiated the redeploy. No deployment was initiated by this operations run.
- GitHub reports the `main` branch object as `protected:false`. The branch-protection endpoint returned 403 to this integration, so effective ruleset enforcement could not be confirmed. An authorized repository administrator should verify that the exact audit/build checks are required before production deployment. Do not change branch rules blindly or bypass the audit.
- PR #32 documentation CI run `42352792917` also completed FAILURE at Production dependency audit; install, Prisma generation/migrations, unit tests and source validation passed; Production build was skipped. PR #32 remains draft and unmerged.


### Media delivery and upload source review — 2026-11-07

- Current-main `backend/src/modules/storage/routes.ts` uses streaming reads for full and byte-range delivery, sets `Accept-Ranges`, `Content-Length` and `Content-Range`, returns 206 for valid ranges and 416 for invalid ranges, and maps local `ENOENT` / S3 missing-object errors to 404.
- `backend/src/lib/media.ts` uses `createReadStream` for local reads and sends an S3 `Range` request for partial reads. `tests/media/range-requests.test.ts` covers bounded/open-ended ranges, suffix ranges, malformed ranges and unsatisfiable ranges.
- The client upload helper prefers presigned storage uploads for files at least 2 MiB and for video/audio, reels and documents. This is code-level evidence of the intended large-media path, not a live performance measurement.
- The serving Railway revision, persistent object availability, upload timings, playback/range seeking, and post-redeploy durability remain unverified. Issue #6 stays open.

### PR #32 CI follow-up — 2026-11-07

- The latest documentation-branch CI run `42352936984` completed FAILURE at Production dependency audit. Install, Prisma generation/migrations, unit tests and source validation passed; production build was skipped. This is the same unresolved audit gate, not a documentation test failure.


## Daily production and commercial-hosting check — 2026-11-07 11:40 Kigali

### Canonical Vercel state and metadata mismatch

- The Vercel team named notsipbook is currently on the Hobby plan (confirmed through the connected Vercel account context).
- The new project is linked to notsip9/NotsipBook. Its project summary reports live=false and its latestDeployment pointer still identifies a preview deployment. Separately, the project-domain inventory reports notsipbook.vercel.app verified and attached to this project, and resolving the canonical hostname returns READY production deployment dpl_HQaRQjvbwrRKtv7oJsrUTVtzBpkY, target production, source redeploy, commit e0a10c0.
- Treat the canonical domain as attached to the new project and resolving to that production deployment, but retain the mismatch between project summary/latestDeployment metadata and the production alias as an item to reconcile. Do not infer that every latest preview is production.
- The old Vercel project has not been deleted. No deletion or domain mutation was performed.
- The last-24-hour Vercel runtime-error query returned no error clusters. This is not a complete availability, latency, or user-workflow test.

### Vercel commercial-plan and data-use risk

- The connected Vercel team plan is Hobby. Vercel's current terms restrict Hobby to personal, non-commercial use; its pricing page describes Pro as the business/professional plan at US$20/month with US$20 included usage credit. NotsipBook is being developed as a commercial product, so the current Hobby plan is a material terms mismatch that requires founder review before ongoing commercial production use.
- Vercel's 19 October 2026 terms state that content submitted under Hobby or trial Pro may be used to train AI/ML models and shared with third parties for model training. The March 2026 changelog describes a self-serve opt-out for model training, but that does not change the non-commercial Hobby restriction or the broader product-improvement provisions.
- Do not send patient data or confidential clinician communications through this deployment. Review the data-preference setting and Vercel terms; do not upgrade, migrate, or change billing without founder approval. No plan or billing change was made.
- Official references: https://vercel.com/legal/terms · https://vercel.com/pricing · https://vercel.com/changelog/updates-to-terms-of-service-march-2026

### Anonymous-session verification and remaining call checks

- GitHub issue #26 records a fresh live cache-miss check on 2026-11-07 at 09:42 Kigali: canonical anonymous session returned HTTP 200 with authenticated=false and two ICE entries containing URLs only; no username, credential, or credentialType fields were present in that response.
- This is positive evidence that the anonymous response was sanitized on the tested route. It does not by itself verify credential rotation, authenticated TURN credentials, two-device call setup, reconnect, media permissions, or call teardown. Keep those end-to-end checks open.
- The GitHub main commit status reports the Railway API service check as SUCCESS. Direct Railway environment/status/log reads still require interactive authorization in the connected Railway tool, so full backend health remains unverified.

### Main-branch CI and release-control gap

- Current main is e0a10c0. GitHub Actions run 42243279098 failed at Production dependency audit. The log reports seven advisories: one high Zod advisory (vulnerable versions below 4.6.6), four moderate findings across fast-uri, glob, and minimatch, and two low fast-uri findings. The production build was skipped. Install, Prisma generation/migrations, unit tests, and source validation passed.
- The READY production deployment dpl_HQaRQjvbwrRKtv7oJsrUTVtzBpkY was created by a redeploy after that audit failure. This is evidence that the current deployment path has not been shown to enforce the audit result; it is not evidence that this operations run initiated the redeploy.
- The main branch object was reported as protected=false; the branch-protection endpoint returned 403 to the connector, so effective repository rulesets remain unknown. An authorized repository administrator should inspect branch rules and deployment gates. Do not bypass or weaken the dependency audit.
- The media 404 fix merged in commit 332f376 maps missing local/S3 objects to 404; it does not restore missing media bytes. The wallet timeout change merged in a859b18 maps a downstream timeout to 503 after five seconds; the full live wallet workflow remains unverified.
- The latest main Dockerfile is not at the repository root, so its current production image recipe was not inspected in this check. The main production build remains unverified because CI skipped it.

### Release decision

- Keep the release HOLD until the dependency audit is remediated, a clean production build and authenticated critical workflows pass, the anonymous and authenticated call paths are both verified, Railway direct health access is restored, and the Vercel Hobby/commercial-use issue is resolved with founder approval.
- No credentials were copied or rotated; no production code, Vercel plan, Railway configuration, domain, deployment, billing, or data was changed by this run.
