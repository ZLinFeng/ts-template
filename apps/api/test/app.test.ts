import { describe, expect, it } from "vitest";
import { buildApp } from "../src/app.ts";
import { APP_CONFIG } from "../src/config/index.ts";
import { TASK_STORE, type TaskStore } from "../src/features/tasks/store.ts";
import { createTestApp } from "./helpers/app.ts";
import { createTestConfig } from "./helpers/config.ts";

describe("API application", () => {
  it("provides the supplied config and closes SQLite on shutdown", async () => {
    const config = createTestConfig();
    const app = await buildApp({ config });
    const store = app.get<TaskStore>(TASK_STORE);

    try {
      await app.init();
      expect(app.get(APP_CONFIG)).toBe(config);
      expect(store.list()).toEqual([]);
    } finally {
      await app.close();
    }

    expect(() => store.list()).toThrow();
  });

  it.each([
    {
      request: {
        method: "POST",
        url: "/api/tasks",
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
        url: "/api/tasks",
        headers: { "content-type": "application/xml" },
        payload: "<task/>"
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
      const app = await createTestApp();
      try {
        const response = await app.inject(request);
        expect(response.statusCode).toBe(expected.statusCode);
        expect(response.json()).toEqual(expected);
      } finally {
        await app.close();
      }
    }
  );
});
