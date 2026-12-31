import { createHash, randomBytes, randomUUID } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeAll, beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { buildApp } from "../../../src/app.ts";
import { resolveConfig } from "../../../src/config/index.ts";
import { DATABASE, type Database } from "../../../src/database.ts";
import { hashPassword } from "../../../src/features/auth/credentials.ts";

const origin = "http://127.0.0.1:5173";
const marker = { "x-requested-with": "XMLHttpRequest" };
const headers = { origin, ...marker };
const password = " " + randomBytes(24).toString("base64url") + " ";
const credentials = { username: "  Demo_User ", password };
const now = Date.UTC(2026, 10, 1);
const user = {
  id: randomUUID(),
  username: "demo_user",
  displayName: null,
  enabled: true,
  version: 1,
  createdAt: new Date(now).toISOString(),
  updatedAt: new Date(now).toISOString()
};
let passwordHash: string;

beforeAll(async () => {
  passwordHash = await hashPassword(password);
});

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now });
});

afterEach(() => {
  vi.useRealTimers();
});

function sessionHeader(response: { cookies: { name: string; value: string }[] }) {
  const [cookie] = response.cookies;
  return cookie.name + "=" + cookie.value;
}

async function setup(envVars: NodeJS.ProcessEnv = {}, env = "test") {
  const config = resolveConfig({
    env,
    envVars: { API_DB_PATH: ":memory:", ...envVars },
    file: { logger: { enabled: false } }
  });
  const app = await buildApp({ config });
  const db = app.get<Database>(DATABASE);
  onTestFinished(async () => {
    if (db.isOpen) await app.close();
  });
  await app.init();
  db.prepare(
    `INSERT INTO users(id, username, username_key, password_hash, created_at, updated_at)
    VALUES(?, ?, ?, ?, ?, ?)`
  ).run(user.id, user.username, user.username, passwordHash, now, now);

  const login = (cookie = "") =>
    app.inject({
      method: "POST",
      url: "/api/auth/login",
      headers: { ...headers, cookie },
      payload: credentials
    });

  const me = (cookie = "") =>
    app.inject({ method: "GET", url: "/api/auth/me", headers: { cookie } });

  return { app, db, login, me, config };
}

describe("session API", () => {
  it("verifies real credentials, responds with a public user and persists only a digest", async () => {
    const { db, login } = await setup();
    const response = await login();
    expect(response.statusCode).toBe(200);
    expect(response.headers["cache-control"]).toBe("no-store");
    expect(Object.keys(response.json()).sort()).toEqual(Object.keys(user).sort());
    expect(response.json()).toEqual(user);
    const [cookie] = response.cookies;
    expect(cookie.name).toBe("session");
    expect(cookie.httpOnly).toBe(true);
    expect(cookie.sameSite).toBe("Lax");
    expect(cookie.path).toBe("/");
    expect(cookie.domain).toBeUndefined();
    expect(cookie.secure).toBeUndefined();
    expect(Buffer.from(cookie.value, "base64url").length).toBe(32);
    const digest = createHash("sha256").update(cookie.value).digest("hex");
    const sessions = db.prepare("SELECT * FROM sessions").all();
    expect(sessions).toHaveLength(1);
    expect(sessions[0].token_hash === digest).toBe(true);
    expect(sessions[0].user_id).toBe(user.id);
    expect(JSON.stringify(sessions).includes(cookie.value)).toBe(false);
    expect(JSON.stringify(db.prepare("SELECT * FROM users").all()).includes(password)).toBe(false);
  });

  it("makes unknown, non-ASCII, disabled, deleted and incorrect credentials indistinguishable", async () => {
    const { app, db } = await setup();
    const invalid = async (username: string, secret: string) => {
      const response = await app.inject({
        method: "POST",
        url: "/api/auth/login",
        headers,
        payload: { username, password: secret }
      });
      expect(response.statusCode).toBe(401);
      expect(response.json()).toEqual({ code: "INVALID_CREDENTIALS", message: "用户名或密码错误" });
      expect(response.headers["cache-control"]).toBe("no-store");
      expect(response.headers["set-cookie"] === undefined).toBe(true);
    };
    await invalid("unknown", password);
    await invalid("unknown", "x");
    await invalid("Kate", "x");
    await invalid(user.username, "x");
    await invalid(user.username, password.trim());
    db.exec("UPDATE users SET username='kate', username_key='kate'");
    await invalid("Kate", password);
    db.exec("UPDATE users SET enabled = 0");
    await invalid("kate", password);
    db.exec("DELETE FROM users");
    await invalid("kate", password);
    expect(db.prepare("SELECT count(*) AS n FROM sessions").get()?.n).toBe(0);
  });

  it("rejects malformed or extra fields without reflecting submitted values", async () => {
    const { app } = await setup();
    for (const payload of [
      { ...credentials, role: "admin" },
      { ...credentials, username: " " },
      { ...credentials, password: "" },
      { ...credentials, password: "😀".repeat(129) },
      { ...credentials, username: 123 },
      "{"
    ]) {
      const response = await app.inject({
        method: "POST",
        url: "/api/auth/login",
        headers: { ...headers, "content-type": "application/json" },
        payload
      });
      expect(response.statusCode).toBe(400);
      expect(response.json()).toEqual({ code: "INVALID_INPUT", message: "请求参数无效" });
    }
  });

  it("checks the configured origin and marker before parsing any login body", async () => {
    const { app, db } = await setup();
    for (const badHeaders of [
      { origin },
      marker,
      { origin, "x-requested-with": "fetch" },
      { ...marker, origin: "http://localhost:5173" },
      { ...marker, origin: origin + ".evil.example", "x-forwarded-host": "127.0.0.1:5173" }
    ]) {
      const response = await app.inject({
        method: "POST",
        url: "/api/auth/login",
        headers: { ...badHeaders, "content-type": "application/json" },
        payload: "{"
      });
      expect(response.statusCode).toBe(403);
      expect(response.json().code).toBe("FORBIDDEN");
    }
    const nonJson = await app.inject({
      method: "POST",
      url: "/api/auth/login",
      headers: { ...headers, "content-type": "text/plain" },
      payload: JSON.stringify(credentials)
    });
    expect(nonJson.statusCode).toBe(415);
    expect(db.prepare("SELECT count(*) AS n FROM sessions").get()?.n).toBe(0);
  });

  it("keeps health available while rejecting production writes without a configured origin", async () => {
    const { app } = await setup({}, "production");
    expect((await app.inject({ method: "GET", url: "/api/health" })).statusCode).toBe(200);
    for (const candidate of [marker, { ...marker, origin: "" }, headers]) {
      const response = await app.inject({
        method: "POST",
        url: "/api/auth/login",
        headers: candidate,
        payload: credentials
      });
      expect(response.statusCode).toBe(403);
    }
  });

  it("uses a host-only Secure cookie behind a configured HTTPS frontend", async () => {
    const webOrigin = "https://app.example.org:9443";
    const { app, login } = await setup({ API_WEB_ORIGIN: webOrigin }, "production");
    expect((await login()).statusCode).toBe(403);
    const response = await app.inject({
      method: "POST",
      url: "/api/auth/login",
      headers: { ...marker, origin: webOrigin },
      payload: credentials
    });
    expect(response.statusCode).toBe(200);
    const [cookie] = response.cookies;
    expect(cookie.name).toBe("__Host-session");
    expect(cookie.secure).toBe(true);
    expect(cookie.httpOnly).toBe(true);
    expect(cookie.domain).toBeUndefined();
    expect(cookie.sameSite).toBe("Lax");
    expect(cookie.path).toBe("/");
  });

  it("authorizes me from the current enabled account and the correct cookie only", async () => {
    const { login, me, db } = await setup();
    const cookie = sessionHeader(await login());
    for (const candidate of ["", "session=invalid", "__Host-" + cookie]) {
      const response = await me(candidate);
      expect(response.statusCode).toBe(401);
      expect(response.json().code).toBe("UNAUTHENTICATED");
      expect(response.headers["cache-control"]).toBe("no-store");
    }
    expect((await me(cookie)).json()).toEqual(user);
    db.exec("UPDATE users SET display_name = '测试', version = version + 1");
    const current = await me(cookie);
    expect(current.headers["cache-control"]).toBe("no-store");
    expect(current.json()).toEqual({ ...user, displayName: "测试", version: 2 });
    db.exec("UPDATE users SET enabled = 0");
    expect((await me(cookie)).statusCode).toBe(401);
    db.exec("UPDATE users SET enabled = 1");
    expect((await me(cookie)).statusCode).toBe(401);
  });

  it("rotates only the caller's session on successful reauthentication", async () => {
    const { login, me, db } = await setup();
    const first = sessionHeader(await login());
    const otherDevice = sessionHeader(await login());
    const second = sessionHeader(await login(first));
    expect(first === second).toBe(false);
    expect((await me(first)).statusCode).toBe(401);
    expect((await me(second)).statusCode).toBe(200);
    expect((await me(otherDevice)).statusCode).toBe(200);
    expect(db.prepare("SELECT count(*) AS n FROM sessions").get()?.n).toBe(2);
  });

  it("blocks cross-site logout, clears the current cookie, and accepts repeated logout", async () => {
    const { app, login, me } = await setup();
    const cookie = sessionHeader(await login());
    const otherDevice = sessionHeader(await login());
    const logout = (value: string, extra: Record<string, string> = headers) =>
      app.inject({
        method: "POST",
        url: "/api/auth/logout",
        headers: { ...extra, cookie: value }
      });
    for (const bad of [{ ...marker, origin: "https://evil.example.org" }, { origin }, marker]) {
      expect((await logout(cookie, bad)).statusCode).toBe(403);
    }
    expect((await me(cookie)).statusCode).toBe(200);
    for (const value of [cookie, cookie, ""]) {
      const response = await logout(value);
      expect(response.statusCode).toBe(204);
      expect(response.body).toBe("");
      expect(response.cookies[0].name).toBe("session");
      expect(response.cookies[0].value.length).toBe(0);
      expect(response.cookies[0].maxAge).toBe(0);
      expect((await me(cookie)).statusCode).toBe(401);
    }
    expect((await me(otherDevice)).statusCode).toBe(200);
  });

  it("refreshes activity but rejects the session at exactly 30 idle minutes", async () => {
    const { login, me, db } = await setup();
    const cookie = sessionHeader(await login());
    vi.setSystemTime(now + 30 * 60_000 - 1);
    expect((await me(cookie)).statusCode).toBe(200);
    vi.setSystemTime(now + 60 * 60_000 - 2);
    expect((await me(cookie)).statusCode).toBe(200);
    vi.setSystemTime(now + 90 * 60_000 - 2);
    expect((await me(cookie)).statusCode).toBe(401);
    expect(db.prepare("SELECT count(*) AS n FROM sessions").get()?.n).toBe(0);
  });

  it("caps even an active session at exactly eight hours", async () => {
    const { login, me } = await setup();
    const cookie = sessionHeader(await login());
    for (let minute = 20; minute < 480; minute += 20) {
      vi.setSystemTime(now + minute * 60_000);
      expect((await me(cookie)).statusCode).toBe(200);
    }
    vi.setSystemTime(now + 8 * 60 * 60_000 - 1);
    expect((await me(cookie)).statusCode).toBe(200);
    vi.setSystemTime(now + 8 * 60 * 60_000);
    expect((await me(cookie)).statusCode).toBe(401);
  });

  it("prunes stale sessions on subsequent login without waiting for replay", async () => {
    const { login, db } = await setup();
    await login();
    vi.setSystemTime(now + 30 * 60_000);
    expect((await login()).statusCode).toBe(200);
    expect(db.prepare("SELECT count(*) AS n FROM sessions").get()?.n).toBe(1);
  });

  it("limits normalized usernames across sources for 15 minutes and reports the remaining wait", async () => {
    const { app, login } = await setup();
    for (let i = 0; i < 10; i++) {
      const response = await app.inject({
        method: "POST",
        url: "/api/auth/login",
        headers,
        remoteAddress: "192.0.2." + (i + 1),
        payload: { username: i % 2 ? " demo_USER " : "DEMO_user", password: "x" }
      });
      expect(response.statusCode).toBe(401);
    }
    const blocked = await login();
    expect(blocked.statusCode).toBe(429);
    expect(blocked.headers["retry-after"]).toBe("900");
    expect(blocked.json().code).toBe("RATE_LIMITED");
    const unrelated = await app.inject({
      method: "POST",
      url: "/api/auth/login",
      headers,
      payload: { username: "other", password: "x" }
    });
    expect(unrelated.statusCode).toBe(401);
    vi.setSystemTime(now + 15 * 60_000 - 1);
    expect((await login()).headers["retry-after"]).toBe("1");
    vi.setSystemTime(now + 15 * 60_000);
    expect((await login()).statusCode).toBe(200);
  });

  it.each([false, true])(
    "limits a source to 60 failures across accounts (trusted proxy %s)",
    async (trusted) => {
      const { app } = await setup(trusted ? { API_TRUSTED_PROXIES: "192.0.2.1" } : {});
      const post = (username: string, client: string, source = "192.0.2.1") =>
        app.inject({
          method: "POST",
          url: "/api/auth/login",
          remoteAddress: source,
          headers: { ...headers, "x-forwarded-for": client },
          payload: { username, password }
        });
      for (let i = 1; i <= 60; i++) {
        const response = await post("unknown_" + i, trusted ? "198.51.100.1" : "198.51.100." + i);
        expect(response.statusCode).toBe(401);
      }
      const limited = await post(user.username, "198.51.100.1");
      expect(limited.statusCode).toBe(429);
      expect(limited.headers["retry-after"]).toBe("900");
      const other = await post(user.username, "198.51.100.2", trusted ? "192.0.2.1" : "192.0.2.2");
      expect(other.statusCode).toBe(200);
    },
    15_000
  );

  it("restores a live session after reopening an isolated SQLite file without plaintext credentials", async () => {
    const directory = mkdtempSync(join(tmpdir(), "api-restart-"));
    onTestFinished(() => rmSync(directory, { recursive: true, force: true }));
    const path = join(directory, "app.sqlite");
    const { app, config, login } = await setup({ API_DB_PATH: path });
    const response = await login();
    expect(response.statusCode).toBe(200);
    const cookie = sessionHeader(response);
    await app.close();
    const file = readFileSync(path);
    expect(file.includes(password)).toBe(false);
    expect(file.includes(response.cookies[0].value)).toBe(false);

    vi.setSystemTime(now + 5 * 60_000);
    const restarted = await buildApp({ config });
    onTestFinished(() => restarted.close());
    await restarted.init();
    const current = await restarted.inject({
      method: "GET",
      url: "/api/auth/me",
      headers: { cookie }
    });
    expect(current.statusCode).toBe(200);
    expect(current.json()).toEqual(user);
  });

  it("rejects undeclared logout fields without revoking an existing session", async () => {
    const { app, login, me } = await setup();
    const cookie = sessionHeader(await login());
    const response = await app.inject({
      method: "POST",
      url: "/api/auth/logout",
      headers: { ...headers, cookie },
      payload: { userId: user.id }
    });
    expect(response.statusCode).toBe(400);
    expect(response.json().code).toBe("INVALID_INPUT");
    expect((await me(cookie)).statusCode).toBe(200);
  });

  it("keeps the previous session and releases the rate-limit slot if rotation cannot commit", async () => {
    const { app, login, me, db } = await setup();
    const cookie = sessionHeader(await login());
    db.exec(`CREATE TEMP TRIGGER reject_rotation BEFORE INSERT ON sessions
      BEGIN SELECT RAISE(ABORT, 'fixture failure'); END`);
    const failed = await login(cookie);
    expect(failed.statusCode).toBe(500);
    expect(failed.body.includes("fixture failure")).toBe(false);
    expect(failed.headers["set-cookie"] === undefined).toBe(true);
    db.exec("DROP TRIGGER reject_rotation");
    expect((await me(cookie)).statusCode).toBe(200);

    for (let i = 0; i < 9; i++) {
      const invalid = await app.inject({
        method: "POST",
        url: "/api/auth/login",
        headers: { ...headers, cookie },
        payload: { ...credentials, password: "x" }
      });
      expect(invalid.statusCode).toBe(401);
    }
    expect((await me(cookie)).statusCode).toBe(200);
    expect((await login(cookie)).statusCode).toBe(200);
  });
});
