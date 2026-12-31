import { describe, expect, it } from "vitest";
import { buildApp } from "../src/app.ts";
import { APP_CONFIG } from "../src/config/index.ts";
import { DATABASE, type Database } from "../src/database.ts";
import { createTestApp } from "./helpers/app.ts";
import { createTestConfig } from "./helpers/config.ts";

describe("API application", () => {
  it("provides the supplied config and closes SQLite on shutdown", async () => {
    const config = createTestConfig();
    const app = await buildApp({ config });
    const db = app.get<Database>(DATABASE);

    try {
      await app.init();
      expect(app.get(APP_CONFIG)).toBe(config);
      expect(db.prepare("SELECT * FROM users").all()).toEqual([]);
    } finally {
      await app.close();
    }

    expect(db.isOpen).toBe(false);
  });

  it.each([
    ["GET", "/api/tasks"],
    ["POST", "/api/tasks"],
    ["PATCH", "/api/tasks/123"],
    ["DELETE", "/api/tasks/123"]
  ] as const)("does not register retired route %s %s", async (method, url) => {
    const app = await createTestApp();
    try {
      const response = await app.inject({ method, url });
      expect(response.statusCode).toBe(404);
      expect(response.json().message).toBe(`Route ${method}:${url} not found`);
    } finally {
      await app.close();
    }
  });

  it.each([
    {
      request: {
        method: "POST",
        url: "/test-body",
        headers: { "content-type": "application/json" },
        payload: "{"
      },
      expected: {
        statusCode: 400,
        code: "FST_ERR_CTP_INVALID_JSON_BODY",
        error: "Bad Request",
        message: "Body is not valid JSON but content-type is set to 'application/json'"
      }
    },
    {
      request: {
        method: "POST",
        url: "/test-body",
        headers: { "content-type": "application/xml" },
        payload: "<body/>"
      },
      expected: {
        statusCode: 415,
        code: "FST_ERR_CTP_INVALID_MEDIA_TYPE",
        error: "Unsupported Media Type",
        message: "Unsupported Media Type"
      }
    },
    {
      request: { method: "GET", url: "/api/missing?x=1" },
      expected: {
        statusCode: 404,
        error: "Not Found",
        message: "Route GET:/api/missing?x=1 not found"
      }
    }
  ] as const)(
    "preserves Fastify's $expected.statusCode response",
    async ({ request, expected }) => {
      const app = await buildApp({ config: createTestConfig() });
      app
        .getHttpAdapter()
        .getInstance()
        .post("/test-body", async () => ({}));
      try {
        await app.init();
        const response = await app.inject(request);
        expect(response.statusCode).toBe(expected.statusCode);
        expect(response.json()).toEqual(expected);
      } finally {
        await app.close();
      }
    }
  );
});
