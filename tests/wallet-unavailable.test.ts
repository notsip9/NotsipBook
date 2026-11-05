import assert from "node:assert/strict";
import { createServer } from "node:net";
import { describe, it } from "node:test";

async function getClosedPort() {
  return new Promise<number>((resolve, reject) => {
    const server = createServer();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      if (!address || typeof address === "string") {
        server.close();
        reject(new Error("Unable to allocate a local port."));
        return;
      }
      const { port } = address;
      server.close(() => resolve(port));
    });
  });
}

describe("wallet service unavailable", () => {
  it("maps an unreachable wallet service to a 503 WALLET_UNAVAILABLE error", async () => {
    const port = await getClosedPort();

    // env is parsed on import, so configure it before loading the client.
    process.env.WALLET_SERVICE_URL = `http://127.0.0.1:${port}`;
    process.env.DATABASE_URL ??= "postgresql://user:pass@127.0.0.1:5432/test";
    process.env.JWT_SECRET ??= "test-jwt-secret-with-enough-length";

    const { getWalletStatusForUser } = await import("../backend/src/lib/wallet-client");

    await assert.rejects(
      () => getWalletStatusForUser("user-1"),
      (error: unknown) => {
        assert.ok(error instanceof Error);
        assert.equal((error as { statusCode?: number }).statusCode, 503);
        assert.equal((error as { code?: string }).code, "WALLET_UNAVAILABLE");
        assert.equal(
          error.message,
          "Wallet is temporarily unavailable. Please try again later.",
        );
        return true;
      },
    );
  });
});
