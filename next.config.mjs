import path from "node:path"
import { fileURLToPath } from "node:url"
import { withSentryConfig } from "@sentry/nextjs"

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)
const isExportBuild = process.env.NEXT_OUTPUT_MODE === "export"
const RETIRED_API_HOST = "notsipbook-api-production-871f.up.railway.app";
const DEFAULT_API_PROXY_ORIGIN = "https://notsipbook-api-production-ccf3a85b.up.railway.app";
const configuredProxyOrigin = (process.env.API_PROXY_ORIGIN || "").trim();
// The retired Railway workspace answers with "Application not found". Keep the
// build working even if the deployment still carries the old project variable.
const apiProxyOrigin = (
  configuredProxyOrigin && !configuredProxyOrigin.includes(RETIRED_API_HOST)
    ? configuredProxyOrigin
    : DEFAULT_API_PROXY_ORIGIN
).replace(/\/+$/, "")

/** @type {import('next').NextConfig} */
const nextConfig = {
  allowedDevOrigins: ['notsip', 'notsip.local', '*.notsip.book'],
  output: isExportBuild ? "export" : undefined,
  // Native builds are static exports without a server. Keeping the public share
  // pages on the `web` extension omits them from the bundle; shared links open
  // in the browser against the deployed web app instead.
  pageExtensions: isExportBuild
    ? ["tsx", "ts", "jsx", "js"]
    : ["web.tsx", "web.ts", "tsx", "ts", "jsx", "js"],
  turbopack: {
    root: __dirname,
  },
  images: {
    unoptimized: true,
  },
  ...(isExportBuild
    ? {}
    : {
        // Socket.IO appends a trailing slash to its handshake path. Without this,
        // Next.js answers /socket.io/ with a 308 before the rewrite runs, which
        // breaks WebSocket upgrades through the Vercel proxy.
        skipTrailingSlashRedirect: true,
        async rewrites() {
          return [
            {
              // Strip /api so /api/health reaches Railway's /health endpoint.
              source: "/api/:path*",
              destination: `${apiProxyOrigin}/:path*`,
            },
            {
              source: "/socket.io",
              destination: `${apiProxyOrigin}/socket.io/`,
            },
            {
              source: "/socket.io/:path*",
              destination: `${apiProxyOrigin}/socket.io/:path*`,
            },
            {
              source: "/storage/:path*",
              destination: `${apiProxyOrigin}/storage/:path*`,
            },
          ]
        },
      }),
}

export default withSentryConfig(nextConfig, {
  silent: true,
  telemetry: false,
  sourcemaps: {
    disable: !process.env.SENTRY_AUTH_TOKEN,
  },
  bundleSizeOptimizations: {
    excludeDebugStatements: true,
    excludeReplayShadowDom: true,
    excludeReplayIframe: true,
  },
})

// Production API proxy is pinned to the Railway service above.
