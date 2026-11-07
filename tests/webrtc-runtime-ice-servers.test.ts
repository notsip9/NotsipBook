import assert from "node:assert/strict";
import { before, describe, it } from "node:test";

type IceServer = {
  urls: string | string[];
  username?: string;
  credential?: string;
  credentialType?: "password";
};

let buildRuntimeIceServers: (
  userId: string | undefined,
  configuredIceServers: IceServer[],
  buildTurnServers: (userId: string) => IceServer[],
) => IceServer[];

before(async () => {
  // The helper module validates environment configuration at import time.
  // Use non-production test defaults only when the test runner has not supplied them.
  process.env.DATABASE_URL ??= "postgresql://test:test@127.0.0.1:5432/notsipbook_test";
  process.env.JWT_SECRET ??= "unit-test-jwt-secret-000000000000";
  process.env.COOKIE_SECURE ??= "true";

  ({ buildRuntimeIceServers } = await import("../backend/src/lib/webrtc"));
});

// These are deliberately fake test-only values; never place provider credentials in fixtures.
describe("runtime ICE server credentials", () => {
  it("excludes TURN/TURNS servers and strips credentials for anonymous sessions", () => {
    const configuredIceServers: IceServer[] = [
      { urls: "stun:stun.example.test:3478" },
      {
        urls: "turn:turn.example.test:3478",
        username: "test-static-user",
        credential: "test-only-static-credential",
        credentialType: "password",
      },
      {
        urls: "TURNS:turn.example.test:5349",
        username: "test-static-user",
        credential: "test-only-static-credential",
        credentialType: "password",
      },
      {
        urls: ["stun:stun2.example.test:3478", "turns:turn2.example.test:5349"],
        username: "test-static-user",
        credential: "test-only-static-credential",
        credentialType: "password",
      },
    ];
    let turnBuilderCalled = false;

    const result = buildRuntimeIceServers(undefined, configuredIceServers, () => {
      turnBuilderCalled = true;
      return [{
        urls: "turn:generated.example.test:3478",
        username: "test-generated-user",
        credential: "test-only-generated-credential",
        credentialType: "password",
      }];
    });

    assert.deepEqual(result, [
      { urls: "stun:stun.example.test:3478" },
    ]);
    assert.equal(turnBuilderCalled, false);
    assert.ok(result.every((server) => {
      const urls = Array.isArray(server.urls) ? server.urls : [server.urls];
      return urls.every((url) => !/^turns?:/i.test(url.trim())) &&
        !("username" in server) && !("credential" in server) && !("credentialType" in server);
    }));
  });

  it("preserves TURN configuration for authenticated sessions", () => {
    const configuredIceServers: IceServer[] = [
      { urls: "stun:stun.example.test:3478" },
      {
        urls: "turn:turn.example.test:3478",
        username: "test-static-user",
        credential: "test-only-static-credential",
        credentialType: "password",
      },
    ];
    const generatedTurnServers: IceServer[] = [{
      urls: "turn:generated.example.test:3478",
      username: "test-user-123",
      credential: "test-only-generated-credential",
      credentialType: "password",
    }];
    let requestedUserId: string | undefined;

    const result = buildRuntimeIceServers("test-user-123", configuredIceServers, (userId) => {
      requestedUserId = userId;
      return generatedTurnServers;
    });

    assert.equal(requestedUserId, "test-user-123");
    assert.deepEqual(result, [...configuredIceServers, ...generatedTurnServers]);
  });
});
