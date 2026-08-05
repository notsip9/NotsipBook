import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import cors from "@fastify/cors";
import Fastify from "fastify";
import {
  API_CORS_METHODS,
  apiCorsOptions,
  getMediaUploadCorsRule,
} from "../backend/src/lib/cors";

describe("production CORS policies", () => {
  const app = Fastify();

  before(async () => {
    await app.register(cors, apiCorsOptions);
    app.route({
      method: ["GET", "POST", "PUT", "PATCH", "DELETE"],
      url: "/resource",
      handler: async () => ({ ok: true }),
    });
    await app.ready();
  });

  after(async () => {
    await app.close();
  });

  for (const method of ["POST", "PUT", "PATCH", "DELETE"]) {
    it(`allows packaged-app ${method} preflights`, async () => {
      const response = await app.inject({
        method: "OPTIONS",
        url: "/resource",
        headers: {
          origin: "https://localhost",
          "access-control-request-method": method,
          "access-control-request-headers": "authorization,content-type",
        },
      });

      assert.equal(response.statusCode, 204);
      assert.equal(
        response.headers["access-control-allow-origin"],
        "https://localhost",
      );
      const allowedMethods = new Set(
        String(response.headers["access-control-allow-methods"])
          .split(",")
          .map((value) => value.trim()),
      );
      for (const requiredMethod of API_CORS_METHODS) {
        assert.equal(allowedMethods.has(requiredMethod), true);
      }
    });
  }

  it("allows direct B2 uploads from the hosted and packaged apps", () => {
    const rule = getMediaUploadCorsRule();

    assert.deepEqual(rule.AllowedMethods, ["HEAD", "GET", "PUT"]);
    assert.deepEqual(rule.AllowedOrigins, [
      "https://notsipbook.vercel.app",
      "https://localhost",
    ]);
    assert.deepEqual(rule.AllowedHeaders, ["*"]);
  });
});
