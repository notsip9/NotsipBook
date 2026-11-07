# NotsipBook Full Platform QA Plan (CEO)

Last updated: 2026-11-07. Current evidence: [Production QA Status — 2026-11-07](operations/QA_STATUS_2026-11-07.md).

## Status snapshot

### Green

- Registration, cookie login, JSON login, session bootstrap, logout/anonymity.
- Anonymous session exposes ICE URLs only — no `username`, `credential`, or `credentialType`.
- Feed, text posts, likes, comments, friends, follows, private chats, message read, and direct-API realtime typing.
- Media upload with a small PNG.
- Notifications, user search, reels feed, and updates feed.
- Operations authorization: ordinary users have no permissions; sensitive operations APIs return 403; admin pages redirect.
- Public `/login` and `/welcome` allow browser zoom (issue #31 closed).
- Production dependency audit and build are green on `72bd685`; local suite is 77/77 after the socket-proxy fix.

### Red / blocked

- **Wallet:** every authenticated wallet endpoint returns 503 `WALLET_UNAVAILABLE` (#36). Balance, PIN setup, transfers, 0.1% fee preview, and ledger checks are blocked.
- **Realtime through Vercel:** `/socket.io/` returned 308 and broke WebSocket upgrades. PR #35 fixes the proxy and is verified locally; live verification is pending deployment.
- **Release gate #26:** TURN rotation evidence, authenticated two-device calls, direct Railway diagnostics, 5xx/latency baseline, and media-volume integrity remain open.
- **Recruitment:** no job/career/application surface exists yet.

## Next concrete fixes

1. Merge PR #35 after exact-head CI; verify live `/socket.io/?EIO=4&transport=polling` is 200 and an authenticated browser socket connects.
2. Deploy or repair the wallet service (#36); add a wallet readiness probe; then verify the 0.1% fee preview and a funded transfer with balanced ledger entries.
3. Obtain authorized Railway access for wallet status, logs, 5xx/latency, and media-volume inspection.
4. Define recruitment requirements — job criteria, application schema, reviewer permissions, privacy, and retention — before building the surface.
5. Deactivate the disposable QA accounts after the pilot QA cycle.
