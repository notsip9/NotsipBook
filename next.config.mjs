import path from "node:path"
import { fileURLToPath } from "node:url"

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)
const isExportBuild = process.env.NEXT_OUTPUT_MODE === "export"
const defaultApiProxyOrigin =
  process.env.NODE_ENV === "production"
    ? "https://notsipbook-production.up.railway.app"
    : "http://127.0.0.1:4000"
const apiProxyOrigin = (process.env.API_PROXY_ORIGIN || defaultApiProxyOrigin).replace(/\/$/, "")

/** @type {import('next').NextConfig} */
const nextConfig = {
  allowedDevOrigins: ['localhost', '127.0.0.1', 'notsip', 'notsip.local', '*.notsip.book'],
  output: isExportBuild ? "export" : undefined,
  turbopack: {
    root: __dirname,
  },
  images: {
    unoptimized: true,
  },
  ...(isExportBuild
    ? {}
    : {
        async rewrites() {
          return [
            {
              source: "/api/:path*",
              destination: `${apiProxyOrigin}/:path*`,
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

export default nextConfig
