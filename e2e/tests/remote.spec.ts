import { expect, test } from "@playwright/test";
import { remoteApi } from "../support/environment.ts";

test("远程只读探测仅匿名访问健康检查", async () => {
  if (!remoteApi) throw new Error("未指定远程来源。");
  const response = await fetch(new URL("/api/health", remoteApi), { redirect: "error" });
  expect(response.status).toBe(200);
  const body: unknown = await response.json().catch(() => null);
  expect(!!body && typeof body === "object" && "status" in body && body.status === "ok").toBe(true);
});
