import { randomBytes, randomUUID } from "node:crypto";
import { beforeAll, describe, expect, it, onTestFinished } from "vitest";
import { DATABASE, type Database } from "../../../src/database.ts";
import { hashPassword } from "../../../src/features/auth/credentials.ts";
import { createTestApp } from "../../helpers/app.ts";

const now = Date.UTC(2026, 0, 1);
const admin = {
  id: randomUUID(),
  username: "Admin",
  displayName: null,
  enabled: true,
  version: 1,
  createdAt: new Date(now).toISOString(),
  updatedAt: new Date(now).toISOString()
};
const password = randomBytes(24).toString("base64url");
let passwordHash: string;

beforeAll(async () => {
  passwordHash = await hashPassword(password);
});

async function setup() {
  const app = await createTestApp();
  onTestFinished(() => app.close());
  const db = app.get<Database>(DATABASE);
  db.prepare(
    `INSERT INTO users(id, username, username_key, password_hash, created_at, updated_at)
     VALUES(?, ?, ?, ?, ?, ?)`
  ).run(admin.id, admin.username, admin.username.toLowerCase(), passwordHash, now, now);
  const login = await app.inject({
    method: "POST",
    url: "/api/auth/login",
    headers: { origin: "http://127.0.0.1:5173", "x-requested-with": "XMLHttpRequest" },
    payload: { username: admin.username, password }
  });
  expect(login.statusCode).toBe(200);
  const [session] = login.cookies;
  const get = (url: string, cookie = `${session.name}=${session.value}`) =>
    app.inject({ method: "GET", url, headers: { cookie } });
  return { db, get };
}

function seedUsers(db: Database) {
  const insert = db.prepare(
    `INSERT INTO users(id, username, username_key, display_name, password_hash, enabled, version, created_at, updated_at)
     VALUES(?, ?, ?, ?, ?, ?, 3, ?, ?)`
  );
  const matches = Array.from({ length: 21 }, (_, index) => {
    const n = index + 1;
    const id = "00000000-0000-4000-8000-" + String(n).padStart(12, "0");
    const username = `team_Qa_${n}`;
    const displayName = `测试账号 ${n}`;
    const enabled = n % 2 === 1;
    // 最新的记录 ID 最小，余下 20 条创建时间相同，横跨两页。
    const created = n === 1 ? now + 2 : now + 1;
    insert.run(
      id,
      username,
      username.toLowerCase(),
      displayName,
      passwordHash,
      Number(enabled),
      created,
      now + 3
    );
    return {
      id,
      username,
      displayName,
      enabled,
      version: 3,
      createdAt: new Date(created).toISOString(),
      updatedAt: new Date(now + 3).toISOString()
    };
  });
  insert.run(randomUUID(), "qaX", "qax", "qa_", passwordHash, 1, now + 4, now + 4);
  return [matches[0], ...matches.slice(1).reverse()];
}

describe("users API", () => {
  it.each(["/api/users", `/api/users/${admin.id}`])(
    "requires a live session of an enabled account for %s",
    async (url) => {
      const { db, get } = await setup();
      const anonymous = await get(url, "");
      expect(anonymous.statusCode).toBe(401);
      expect(anonymous.json()).toEqual({ code: "UNAUTHENTICATED", message: "请重新登录" });
      expect(anonymous.headers["cache-control"]).toBe("no-store");

      const response = await get(url);
      expect(response.statusCode).toBe(200);
      expect(response.headers["cache-control"]).toBe("no-store");
      expect(response.json()).toEqual(
        url === "/api/users" ? { items: [admin], total: 1, page: 1, pageSize: 20 } : admin
      );

      db.exec("UPDATE users SET enabled = 0");
      const disabled = await get(url);
      expect(disabled.statusCode).toBe(401);
      expect(disabled.json()).toEqual(anonymous.json());
    }
  );

  it("pages a case-insensitive literal username substring in stable creation and ID order", async () => {
    const { db, get } = await setup();
    const matches = seedUsers(db);
    const first = await get("/api/users?q=%20QA_%20");
    const last = await get("/api/users?q=qa_&page=2&pageSize=20");
    expect(first.statusCode).toBe(200);
    expect(last.statusCode).toBe(200);
    expect(first.json()).toEqual({ items: matches.slice(0, 20), total: 21, page: 1, pageSize: 20 });
    expect(last.json()).toEqual({ items: matches.slice(20), total: 21, page: 2, pageSize: 20 });
    expect((await get("/api/users?q=qa_&page=3")).json()).toEqual({
      items: [],
      total: 21,
      page: 3,
      pageSize: 20
    });
    expect((await get("/api/users?q=missing")).json()).toEqual({
      items: [],
      total: 0,
      page: 1,
      pageSize: 20
    });
  });

  it("applies each enabled filter to both page and count, including single-character searches", async () => {
    const { db, get } = await setup();
    const matches = seedUsers(db);
    for (const enabled of [true, false]) {
      const response = await get(`/api/users?q=_&enabled=${enabled}&page=2&pageSize=3`);
      expect(response.statusCode).toBe(200);
      expect(response.json()).toEqual({
        items: matches.filter((user) => user.enabled === enabled).slice(3, 6),
        total: enabled ? 11 : 10,
        page: 2,
        pageSize: 3
      });
    }
    const all = await get("/api/users?q=%20%20&pageSize=100");
    expect(all.json().total).toBe(23);
    expect(all.json().items).toHaveLength(23);
  });

  it("returns only public details for a disabled target, then 404 for its deleted ID", async () => {
    const { db, get } = await setup();
    const target = seedUsers(db).find((user) => !user.enabled)!;
    const url = `/api/users/${target.id}`;
    const response = await get(url);
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual(target);
    db.prepare("DELETE FROM users WHERE id = ?").run(target.id);
    const missing = await get(url);
    expect(missing.statusCode).toBe(404);
    expect(missing.json()).toEqual({ code: "USER_NOT_FOUND", message: "用户不存在" });
    expect(missing.headers["cache-control"]).toBe("no-store");
    expect((await get(url, "")).statusCode).toBe(401);
  });

  it("rejects malformed or extra query fields only after authentication, without reflecting them", async () => {
    const { get } = await setup();
    for (const query of [
      "q=bad%20name",
      "q=%25",
      "q=Kate",
      "q=" + "x".repeat(33),
      "q=a&q=b",
      "enabled=0",
      "enabled=True",
      "enabled=",
      "enabled=true&enabled=false",
      "page=0",
      "page=-2",
      "page=1.5",
      "page=1e2",
      "page=9007199254740992",
      "pageSize=0",
      "pageSize=101",
      "pageSize=",
      "pageSize=2&pageSize=2",
      "role=unknown"
    ]) {
      const response = await get("/api/users?" + query);
      expect(response.statusCode, query).toBe(400);
      expect(response.json()).toEqual({ code: "INVALID_INPUT", message: "请求参数无效" });
      expect(response.headers["cache-control"]).toBe("no-store");
    }
    expect((await get("/api/users?page=-1", "")).statusCode).toBe(401);
    expect((await get(`/api/users/${admin.id}?role=unknown`)).statusCode).toBe(400);
    const largest = await get(
      "/api/users?q=" + "a".repeat(32) + "&page=9007199254740991&pageSize=100"
    );
    expect(largest.statusCode).toBe(200);
    expect(largest.json()).toEqual({
      items: [],
      total: 0,
      page: Number.MAX_SAFE_INTEGER,
      pageSize: 100
    });
  });
});
