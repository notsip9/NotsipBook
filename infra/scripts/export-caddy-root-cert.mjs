import { execFileSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";

const outputPath = resolve(process.cwd(), "infra", "certs", "notsip-local-root.crt");
const nativeRootCertPath = resolve(
  process.cwd(),
  "infra",
  "caddy",
  "native-data",
  "pki",
  "authorities",
  "local",
  "root.crt",
);

function run(command, args) {
  return execFileSync(command, args, {
    cwd: process.cwd(),
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  }).trim();
}

mkdirSync(dirname(outputPath), { recursive: true });

if (existsSync(nativeRootCertPath)) {
  copyFileSync(nativeRootCertPath, outputPath);
  console.log(`Exported local CA certificate to ${outputPath}`);
  process.exit(0);
}

let containerId = "";
try {
  containerId = run("docker", ["compose", "ps", "-q", "caddy"]);
} catch {
  containerId = "";
}

if (!containerId) {
  throw new Error(
    "No native Caddy certificate was found, and Docker Caddy is not running. Start the native runtime or `docker compose up -d caddy` first.",
  );
}

execFileSync("docker", ["cp", `${containerId}:/data/caddy/pki/authorities/local/root.crt`, outputPath], {
  cwd: process.cwd(),
  stdio: "inherit",
});

console.log(`Exported local CA certificate to ${outputPath}`);
