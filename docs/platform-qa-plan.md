# NotsipBook Full Platform QA Plan (CEO)
Goal: validate every surface and report red/yellow/green until 200.

## What works now (live probes)
- Auth register/login endpoints return 200.
- Notifications empty for new users.
- Search users returns paginated flow.
- Wallet now returns graceful 503 (was 500).
- Platform runtime reachable.

## What is blocked today
- Wallet balance returns 500 with `fetch failed` behind Railway wallet-service idling/unreachable at notsipbook-api-production.up.railway.app.
- `/api/v1/auth/session` still leaks TURN creds to anonymous requests (Gate #26 open).
- Admin endpoints (operations) present but need role elevation (no easy admin-role path provided).

## Next concrete fixes
1. Railway dashboard access to restart or redeploy `wallet-service`; verify `/internal/ping` or `/health`.
2. Re-deploy backend after #27/#25 and verify anonymous auth/session drops creds.
3. Inspect UI/admin flows visually.
4. Push an explicit QA checklist covering chat, media, posts/reels/comments, notifications, search, wallet, verification, hiring/admin.
5. Wire a public job application form + criteria (backend verify/app + operations staff).
