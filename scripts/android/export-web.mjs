import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";

const packageManager = process.platform === "win32" ? "pnpm.cmd" : "pnpm";
const outStorageDir = path.join(process.cwd(), "out", "storage");

console.log("[notsipbook] Exporting packaged web app with dynamic LAN discovery enabled");

const result = spawnSync(packageManager, ["build:app"], {
  cwd: process.cwd(),
  stdio: "inherit",
  shell: process.platform === "win32",
  env: {
    ...process.env,
    NEXT_OUTPUT_MODE: "export",
    NEXT_PUBLIC_AUTH_MODE: "token",
    NEXT_PUBLIC_ENABLE_PWA: "false",
  },
});

if (result.status !== 0) {
  process.exit(result.status ?? 1);
}

// Runtime media is served by the LAN backend/Caddy, not embedded into the APK.
// Keeping generated uploads out of Capacitor assets prevents huge builds and stale/private media leaks.
fs.rmSync(outStorageDir, { recursive: true, force: true });
