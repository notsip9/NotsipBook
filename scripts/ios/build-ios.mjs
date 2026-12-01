import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";

const rootDir = process.cwd();
const iosDir = path.join(rootDir, "ios");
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
const requestedAction = (process.argv[2] ?? "prepare").toLowerCase();
const productionBackendOrigin = "https://notsipbook-api-production-ccf3a85b.up.railway.app";
const nativeBackendOrigin = (process.env.NATIVE_BACKEND_ORIGIN ?? productionBackendOrigin)
  .trim()
  .replace(/\/$/, "");
const marketingVersion = (process.env.IOS_VERSION_NAME ?? "").trim();
const buildNumber = (process.env.IOS_BUILD_NUMBER ?? "").trim();
const developmentTeam = (process.env.IOS_DEVELOPMENT_TEAM ?? "").trim();
const provisioningProfileSpecifier = (process.env.IOS_PROVISIONING_PROFILE_SPECIFIER ?? "").trim();

if (!activePackageManagerScript && !fs.existsSync(corepackScript)) {
  throw new Error(`Corepack was not found at ${corepackScript}.`);
}

function run(command, args, options = {}) {
  const result = spawnSync(command, args, {
    cwd: options.cwd ?? rootDir,
    stdio: "inherit",
    shell:
      options.shell ??
      (process.platform === "win32" && /\.(?:cmd|bat)$/i.test(command)),
    env: {
      ...process.env,
      NATIVE_BUILD_MODE: "production",
      ...options.env,
    },
  });
  return result.status ?? 1;
}

if (nativeBackendOrigin !== productionBackendOrigin) {
  throw new Error(`NATIVE_BACKEND_ORIGIN must be ${productionBackendOrigin}.`);
}

if (run(packageManager, [...packageManagerPrefix, "ios:web:export"]) !== 0) {
  process.exit(1);
}

if (!fs.existsSync(path.join(iosDir, "App"))) {
  if (run(packageManager, [...packageManagerPrefix, "ios:cap:add"]) !== 0) {
    process.exit(1);
  }
}

if (run(packageManager, [...packageManagerPrefix, "ios:cap:sync"]) !== 0) {
  process.exit(1);
}

if (requestedAction === "prepare") {
  console.log(`[notsipbook] iOS project prepared at ${iosDir}`);
  process.exit(0);
}

if (process.platform !== "darwin") {
  throw new Error("An iOS archive requires macOS with Xcode and Apple signing credentials.");
}

const archivePath = path.join(iosDir, "build", "NotsipBook.xcarchive");
const xcodeArgs = [
  "-workspace",
  "App/App.xcworkspace",
  "-scheme",
  "App",
  "-configuration",
  "Release",
  "-destination",
  "generic/platform=iOS",
  "-archivePath",
  archivePath,
  "archive",
];

if (process.env.IOS_DISABLE_CODE_SIGNING === "true") {
  xcodeArgs.push("CODE_SIGNING_ALLOWED=NO", "CODE_SIGNING_REQUIRED=NO");
} else {
  if (developmentTeam) {
    xcodeArgs.push(`DEVELOPMENT_TEAM=${developmentTeam}`);
  }
  if (provisioningProfileSpecifier) {
    xcodeArgs.push(
      "CODE_SIGN_STYLE=Manual",
      `PROVISIONING_PROFILE_SPECIFIER=${provisioningProfileSpecifier}`,
    );
  }
}

if (marketingVersion) {
  xcodeArgs.push(`MARKETING_VERSION=${marketingVersion}`);
}
if (buildNumber) {
  xcodeArgs.push(`CURRENT_PROJECT_VERSION=${buildNumber}`);
}

if (run("xcodebuild", xcodeArgs, { cwd: iosDir }) !== 0) {
  process.exit(1);
}

console.log(`[notsipbook] iOS archive output: ${archivePath}`);
