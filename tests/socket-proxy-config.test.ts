import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, it } from "node:test";

const configPath = fileURLToPath(new URL("../next.config.mjs", import.meta.url));
const config = readFileSync(configPath, "utf8");

describe("Next.js socket.io proxy configuration", () => {
  it("keeps trailing-slash requests from redirecting before rewrites", () => {
    assert.match(config, /skipTrailingSlashRedirect:\s*true/);
  });

  it("proxies the exact handshake path with the trailing slash Socket.IO requires", () => {
    assert.match(config, /source:\s*"\/socket\.io"/);
    assert.match(config, /destination:\s*`\$\{apiProxyOrigin\}\/socket\.io\/`/);
  });

  it("proxies Socket.IO subpaths and keeps the API and storage rewrites", () => {
    assert.match(config, /source:\s*"\/socket\.io\/:path\*"/);
    assert.match(config, /source:\s*"\/api\/:path\*"/);
    assert.match(config, /source:\s*"\/storage\/:path\*"/);
  });
});
