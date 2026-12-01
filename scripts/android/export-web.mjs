import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";

const activePackageManagerScript =
  process.env.npm_execpath && fs.existsSync(process.env.npm_execpath)
    ? process.env.npm_execpath
    : null;
const corepackScript = path.join(
  path.dirname(process.execPath),
  "node_modules",
  "corepack",
  "dist",
  "corepack.js",
);
const packageManager = process.execPath;
const packageManagerPrefix = activePackageManagerScript
  ? [activePackageManagerScript]
  : [corepackScript, "pnpm"];
const outStorageDir = path.join(process.cwd(), "out", "storage");
const productionBackendOrigin = "https://notsipbook-api-production-ccf3a85b.up.railway.app";
const nativeBackendOrigin = (process.env.NATIVE_BACKEND_ORIGIN ?? productionBackendOrigin)
  .trim()
  .replace(/\/$/, "");

if (nativeBackendOrigin !== productionBackendOrigin) {
  throw new Error(`NATIVE_BACKEND_ORIGIN must be ${productionBackendOrigin}.`);
}
if (!activePackageManagerScript && !fs.existsSync(corepackScript)) {
  throw new Error(`Corepack was not found at ${corepackScript}.`);
}

console.log(`[notsipbook] Exporting native app for ${nativeBackendOrigin}`);

const result = spawnSync(packageManager, [...packageManagerPrefix, "build:app"], {
  cwd: process.cwd(),
  stdio: "inherit",
  shell: false,
  env: {
    ...process.env,
    NEXT_OUTPUT_MODE: "export",
    NEXT_PUBLIC_AUTH_MODE: "token",
    NEXT_PUBLIC_ENABLE_PWA: "false",
    NEXT_PUBLIC_API_URL: nativeBackendOrigin ? `${nativeBackendOrigin}/v1` : "/api/v1",
    NEXT_PUBLIC_SOCKET_URL: nativeBackendOrigin || "",
    NEXT_PUBLIC_NATIVE_BACKEND_ORIGIN: nativeBackendOrigin,
  },
});

if (result.status !== 0) {
  if (result.error) {
    console.error(result.error);
  }
  process.exit(result.status ?? 1);
}

// Runtime media is served by the production backend, not embedded into the app.
// Keeping generated uploads out of Capacitor assets prevents huge builds and stale/private media leaks.
fs.rmSync(outStorageDir, { recursive: true, force: true });
