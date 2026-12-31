import { createApiClient } from "@best-ts/shared";
import { afterEach, describe, expect, it, vi } from "vitest";

const user = {
  id: "test-user",
  username: "demo_user",
  displayName: null,
  enabled: true,
  version: 1,
  createdAt: "2026-12-30T01:00:00.000Z",
  updatedAt: "2026-12-30T01:00:00.000Z"
};

describe("session client", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("posts JSON to the same origin and only accepts a public user", async () => {
    const input = { username: "demo_user", password: "  test  " };
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(Response.json(user))
      .mockResolvedValueOnce(Response.json({ ...user, passwordHash: "unexpected" }));
    vi.stubGlobal("fetch", fetch);
    const api = createApiClient();

    expect(await api.login(input)).toEqual(user);
    const [path, options] = fetch.mock.calls[0] as [string, RequestInit];
    expect(path).toBe("/api/auth/login");
    expect(options).toMatchObject({
      method: "POST",
      mode: "same-origin",
      credentials: "same-origin",
      cache: "no-store",
      redirect: "error"
    });
    const headers = new Headers(options.headers);
    expect(headers.get("Content-Type")).toBe("application/json");
    expect(headers.get("X-Requested-With")).toBe("XMLHttpRequest");
    expect(JSON.parse(String(options.body)).password === input.password).toBe(true);
    await expect(api.login(input)).rejects.toThrow("Unexpected response");
  });

  it("reads the current identity with cancellation and logs out without parsing a 204", async () => {
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(Response.json(user))
      .mockResolvedValueOnce(new Response(null, { status: 204 }));
    vi.stubGlobal("fetch", fetch);
    const api = createApiClient();
    const controller = new AbortController();
    expect(await api.me(controller.signal)).toEqual(user);
    const [path, options] = fetch.mock.calls[0] as [string, RequestInit];
    expect(path).toBe("/api/auth/me");
    controller.abort();
    expect(options.signal?.aborted).toBe(true);
    expect(await api.logout()).toBeUndefined();
    expect(fetch.mock.calls[1]).toMatchObject([
      "/api/auth/logout",
      { method: "POST", mode: "same-origin", headers: { "X-Requested-With": "XMLHttpRequest" } }
    ]);
  });

  it("exposes typed HTTP errors and Retry-After, excluding arbitrary server output", async () => {
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(
        Response.json(
          { code: "RATE_LIMITED", message: "请稍后重试" },
          { status: 429, headers: { "Retry-After": "42" } }
        )
      )
      .mockResolvedValueOnce(
        Response.json({ message: "unexpected private data" }, { status: 500 })
      );
    vi.stubGlobal("fetch", fetch);
    const api = createApiClient();
    await expect(api.me()).rejects.toMatchObject({
      name: "ApiError",
      status: 429,
      code: "RATE_LIMITED",
      message: "请稍后重试",
      retryAfter: 42
    });
    await expect(api.me()).rejects.toMatchObject({
      status: 500,
      code: "HTTP_ERROR",
      message: "HTTP 500"
    });
  });

  it("requires a confirmed 204 before treating logout as complete", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("<html></html>")));
    await expect(createApiClient().logout()).rejects.toThrow("Unexpected response");
  });

  it("refuses a foreign auth destination before transmitting a request", async () => {
    const fetch = vi.fn().mockResolvedValue(Response.json(user));
    vi.stubGlobal("fetch", fetch);
    vi.stubGlobal("location", new URL("https://app.example.org"));
    const api = createApiClient("https://other.example.org");
    await expect(api.login({ username: "demo_user", password: "x" })).rejects.toThrow(
      "same-origin"
    );
    expect(fetch).not.toHaveBeenCalled();
  });
});
