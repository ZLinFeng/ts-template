import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { verify } from "argon2";
import { describe, expect, it, onTestFinished } from "vitest";
import { APP_ROOT } from "../src/config/index.ts";
import { openDatabase } from "../src/database.ts";

function newDatabase() {
  const directory = mkdtempSync(join(tmpdir(), "init-admin-"));
  const path = join(directory, "app.sqlite");
  const db = openDatabase(path);
  onTestFinished(() => {
    db.close();
    rmSync(directory, { recursive: true });
  });
  return { path, db, directory };
}

async function run(path: string, args: string[], input: string) {
  const child = spawn(
    process.execPath,
    ["--conditions=development", "--import", "tsx", "src/init-admin.ts", ...args],
    {
      cwd: APP_ROOT,
      env: { API_DB_PATH: path, API_ENV: "test" }
    }
  );
  let output = "";
  for (const stream of [child.stdout, child.stderr]) {
    stream.setEncoding("utf8").on("data", (chunk) => (output += chunk));
  }
  child.stdin.end(input);
  const [code] = await once(child, "close");
  expect(output.includes("$argon2")).toBe(false);
  for (const value of [...input.split(/\r?\n/), ...args.slice(1)]) {
    if (value.trim()) expect(output.includes(value.trim())).toBe(false);
  }
  return code;
}

describe("init-admin", () => {
  it("creates exactly one enabled administrator in the configured account database", async () => {
    const { db, path } = newDatabase();
    const password = ` ${randomUUID()} `;
    expect(await run(path, [" First.Admin "], password + "\r\n")).toBe(0);
    expect(db.prepare("SELECT username, username_key, enabled, version FROM users").all()).toEqual([
      { username: "First.Admin", username_key: "first.admin", enabled: 1, version: 1 }
    ]);
    const hash = String(db.prepare("SELECT password_hash FROM users").get()?.password_hash);
    expect(await verify(hash, password)).toBe(true);
    expect(await verify(hash, password.trim())).toBe(false);
    expect(db.prepare("SELECT count(*) AS count FROM sessions").get()?.count).toBe(0);
  });

  it("rejects repeated and concurrent attempts without changing the winner's password", async () => {
    const { db, path } = newDatabase();
    const attempts = ["One", "Two"].map((username) => ({ username, password: randomUUID() }));
    const codes = await Promise.all(
      attempts.map(({ username, password }) => run(path, [username], password))
    );
    const winner = attempts[codes.indexOf(0)];
    expect([...codes].sort()).toEqual([0, 1]);
    const original = db.prepare("SELECT id, username, password_hash FROM users").get()!;
    expect(original.username).toBe(winner.username);
    expect(await verify(String(original.password_hash), winner.password)).toBe(true);
    expect(await run(path, [winner.username], randomUUID())).toBe(1);
    const rows = db.prepare("SELECT id, password_hash, version FROM users").all();
    expect(rows.length).toBe(1);
    expect(rows[0].id).toBe(original.id);
    expect(rows[0].password_hash === original.password_hash).toBe(true);
    expect(rows[0].version).toBe(1);
  });

  it("rejects missing, blank or out-of-range passwords without a default", async () => {
    const { db, path } = newDatabase();
    for (const input of ["", " ".repeat(15), "🔑".repeat(14), "🔑".repeat(129)]) {
      expect(await run(path, ["Admin"], input)).toBe(1);
    }
    expect(db.prepare("SELECT 1 FROM users").get()).toBeUndefined();
  });

  it("accepts exactly one username argument and never takes a password from argv", async () => {
    const { db, path } = newDatabase();
    for (const args of [[], ["  "], ["bad name"], ["Admin", "forbidden-argument"]]) {
      expect(await run(path, args, randomUUID())).toBe(1);
    }
    expect(db.prepare("SELECT 1 FROM users").get()).toBeUndefined();
  });

  it("refuses a process-private in-memory database", async () => {
    expect(await run(":memory:", ["Admin"], randomUUID())).toBe(1);
  });

  it("leaves a legacy task database untouched even under a different filename", async () => {
    const { directory } = newDatabase();
    const legacyPath = join(directory, "legacy.sqlite");
    const legacy = new DatabaseSync(legacyPath);
    legacy.exec("CREATE TABLE tasks (id TEXT PRIMARY KEY)");
    legacy.close();
    const before = readFileSync(legacyPath);
    expect(await run(legacyPath, ["Admin"], randomUUID())).toBe(1);
    expect(readFileSync(legacyPath).equals(before)).toBe(true);
  });

  it("rejects multiple stdin lines instead of accepting a password that cannot be typed", async () => {
    const { db, path } = newDatabase();
    expect(await run(path, ["Admin"], `${randomUUID()}\n${randomUUID()}\n`)).toBe(1);
    expect(db.prepare("SELECT 1 FROM users").get()).toBeUndefined();
  });
});
