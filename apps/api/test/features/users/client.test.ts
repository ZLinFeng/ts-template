import { createApiClient, type PublicUser, type UserList } from "@best-ts/shared";
import { afterEach, describe, expect, it, vi } from "vitest";

const user: PublicUser = {
  id: "test-user",
  username: "team_qa",
  displayName: null,
  enabled: false,
  version: 3,
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-02T00:00:00.000Z"
};
const list: UserList = { items: [user], total: 21, page: 2, pageSize: 20 };

describe("users client", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("uses cancellable same-origin requests, trimming q and preserving false", async () => {
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(Response.json(list))
      .mockResolvedValueOnce(Response.json(user))
      .mockResolvedValueOnce(Response.json(list));
    vi.stubGlobal("fetch", fetch);
    const api = createApiClient();
    const controller = new AbortController();
    const query = { q: "  qa_ ", enabled: false, page: 2, pageSize: 20 };
    expect(await api.listUsers(query, controller.signal)).toEqual(list);
    expect(await api.getUser("test/user?#", controller.signal)).toEqual(user);
    await api.listUsers();
    expect(fetch.mock.calls.map(([url]) => url)).toEqual([
      "/api/users?q=qa_&enabled=false&page=2&pageSize=20",
      "/api/users/test%2Fuser%3F%23",
      "/api/users"
    ]);
    controller.abort();
    for (const [, options] of fetch.mock.calls.slice(0, 2)) {
      expect(options).toMatchObject({
        mode: "same-origin",
        credentials: "same-origin",
        redirect: "error",
        cache: "no-store"
      });
      expect(options.signal.aborted).toBe(true);
    }
  });

  it("rejects foreign destinations and dot segments before fetching", async () => {
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    vi.stubGlobal("location", new URL("https://app.example.org"));
    const foreign = createApiClient("https://other.example.org");
    await expect(foreign.listUsers()).rejects.toThrow("same-origin");
    await expect(foreign.getUser(user.id)).rejects.toThrow("same-origin");
    await expect(createApiClient().getUser("..")).rejects.toThrow("Invalid user ID");
    expect(fetch).not.toHaveBeenCalled();
  });

  it("rejects private fields and malformed pagination without including query data in errors", async () => {
    const privateUser = { ...user, password_hash: "unexpected" };
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(Response.json({ ...list, items: [privateUser] }))
      .mockResolvedValueOnce(Response.json({ ...list, pageSize: 0 }))
      .mockResolvedValueOnce(Response.json(privateUser))
      .mockResolvedValueOnce(
        Response.json({ code: "USER_NOT_FOUND", message: "用户不存在" }, { status: 404 })
      );
    vi.stubGlobal("fetch", fetch);
    const api = createApiClient();
    await expect(api.listUsers({ q: user.username })).rejects.toThrow(
      /^Unexpected response(?!.*team_qa)/
    );
    await expect(api.listUsers()).rejects.toThrow("Unexpected response");
    await expect(api.getUser(user.id)).rejects.toThrow("Unexpected response");
    await expect(api.getUser(user.id)).rejects.toMatchObject({
      status: 404,
      code: "USER_NOT_FOUND"
    });
  });
});
