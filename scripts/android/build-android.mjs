import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";

const rootDir = process.cwd();
const androidDir = path.join(rootDir, "android");
const androidPackagedStorageDir = path.join(androidDir, "app", "src", "main", "assets", "public", "storage");
const gradleHome = path.join(rootDir, ".gradle-user");
const wrapper = process.platform === "win32" ? "gradlew.bat" : "./gradlew";
const packageManager = process.platform === "win32" ? "pnpm.cmd" : "pnpm";
const requestedVariant = (process.argv[2] ?? "debug").toLowerCase();
const requestedTask =
  requestedVariant === "release"
    ? "assembleRelease"
    : requestedVariant === "bundle" || requestedVariant === "aab"
      ? "bundleRelease"
      : "assembleDebug";
const gradleVersion = "8.11.1";

function findJavaHome() {
  if (process.env.JAVA_HOME && fs.existsSync(path.join(process.env.JAVA_HOME, "bin", process.platform === "win32" ? "java.exe" : "java"))) {
    return process.env.JAVA_HOME;
  }

  const candidates = [
    "C:\\Program Files\\Microsoft\\jdk-21.0.10.7-hotspot",
    "C:\\Program Files\\Microsoft\\jdk-21.0.9.10-hotspot",
    "C:\\Program Files\\Microsoft\\jdk-21.0.8.9-hotspot",
  ];

  for (const candidate of candidates) {
    if (fs.existsSync(path.join(candidate, "bin", "java.exe"))) {
      return candidate;
    }
  }

  throw new Error("JDK 21 was not found. Install Microsoft OpenJDK 21 before building Android.");
}

function run(command, args, options = {}) {
  const result = spawnSync(command, args, {
    cwd: options.cwd ?? rootDir,
    stdio: "inherit",
    shell: process.platform === "win32",
    env: {
      ...process.env,
      ...options.env,
    },
  });

  return result.status ?? 1;
}

function normalizeTransformCache() {
  const transformsDir = path.join(gradleHome, "caches", gradleVersion, "transforms");
  if (!fs.existsSync(transformsDir)) {
    return;
  }

  /** @type {Map<string, fs.Dirent[]>} */
  const groups = new Map();
  for (const entry of fs.readdirSync(transformsDir, { withFileTypes: true })) {
    if (!entry.isDirectory()) {
      continue;
    }

    const match = entry.name.match(/^([0-9a-f]{32})-[0-9a-f-]{36}$/);
    if (!match) {
      continue;
    }

    const list = groups.get(match[1]) ?? [];
    list.push(entry);
    groups.set(match[1], list);
  }

  for (const [baseName, entries] of groups.entries()) {
    const baseDir = path.join(transformsDir, baseName);
    const sorted = entries
      .map((entry) => ({
        name: entry.name,
        fullPath: path.join(transformsDir, entry.name),
        mtimeMs: fs.statSync(path.join(transformsDir, entry.name)).mtimeMs,
      }))
      .sort((left, right) => right.mtimeMs - left.mtimeMs);

    if (!fs.existsSync(baseDir) && sorted[0]) {
      fs.renameSync(sorted[0].fullPath, baseDir);
      sorted.shift();
    }

    for (const extra of sorted) {
      fs.rmSync(extra.fullPath, { recursive: true, force: true });
    }
  }
}

const javaHome = findJavaHome();
const env = {
  JAVA_HOME: javaHome,
  PATH: `${path.join(javaHome, "bin")}${path.delimiter}${process.env.PATH ?? ""}`,
  GRADLE_USER_HOME: gradleHome,
};

if (run(packageManager, ["android:web:export"], { env }) !== 0) {
  process.exit(1);
}

if (!fs.existsSync(path.join(androidDir, "app"))) {
  if (run(packageManager, ["android:cap:add"], { env }) !== 0) {
    process.exit(1);
  }
}

fs.rmSync(androidPackagedStorageDir, { recursive: true, force: true });

if (run(packageManager, ["android:cap:sync"], { env }) !== 0) {
  process.exit(1);
}

fs.rmSync(androidPackagedStorageDir, { recursive: true, force: true });

run(wrapper, ["--stop"], { cwd: androidDir, env });

let success = false;
const gradleArgs = [requestedTask, "--no-daemon", "--console=plain", "--stacktrace", "--warning-mode=summary"];
for (let attempt = 1; attempt <= 3; attempt += 1) {
  console.log(`\n[notsipbook] Android ${requestedTask} attempt ${attempt}/3\n`);
  const exitCode = run(wrapper, gradleArgs, { cwd: androidDir, env });
  if (exitCode === 0) {
    success = true;
    break;
  }

  normalizeTransformCache();
}

if (!success) {
  process.exit(1);
}

if (requestedTask === "bundleRelease") {
  const bundlePath = path.join(androidDir, "app", "build", "outputs", "bundle", "release");
  console.log(`\n[notsipbook] Android release AAB output: ${bundlePath}\n`);
} else {
  const variant = requestedTask === "assembleRelease" ? "release" : "debug";
  const apkPath = path.join(androidDir, "app", "build", "outputs", "apk", variant);
  console.log(`\n[notsipbook] Android ${variant} APK output: ${apkPath}\n`);
}
