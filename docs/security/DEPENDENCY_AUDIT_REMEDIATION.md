# Production dependency audit remediation

The production dependency audit was repaired using the repository's pinned pnpm toolchain. The generated lockfile was verified with a frozen install, and `pnpm audit --prod` reported no known vulnerabilities.

## Key changes

- Refresh patched resolutions for Next.js, Fastify, fast-uri, sharp, engine.io, brace-expansion, js-yaml, tar, and other transitive packages flagged by the audit.
- Preserve compatibility for legacy `minimatch@3` consumers by pinning `brace-expansion@<2.0.0` to patched `1.1.21`; allowing the broad 5.x override to apply there breaks ESLint's `braceExpand` API.
- Keep `package.json` and `pnpm-lock.yaml` aligned and use `pnpm install --frozen-lockfile` in CI.

## Verification

- Frozen dependency install: passed in the audit-repair runner.
- Production dependency audit: passed with “No known vulnerabilities found.”
- Full repository CI, including lint/type validation and production build, must pass on the final pull request head before merge.
