import { execFile } from "node:child_process";
import {
  chmodSync,
  existsSync,
  linkSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { constants, DatabaseSync } from "node:sqlite";
import { promisify } from "node:util";
import { afterEach, expect, it } from "vitest";
import { buildApp } from "../src/app.ts";
import {
  migrateDatabase,
  openDatabase,
  readTransaction,
  writeTransaction
} from "../src/database.ts";
import { createTestConfig } from "./helpers/config.ts";

const directories: string[] = [];

function databaseFile(name = "app.sqlite") {
  const dir = mkdtempSync(join(tmpdir(), "api-database-"));
  directories.push(dir);
  return join(dir, name);
}

afterEach(() => {
  for (const dir of directories.splice(0)) rmSync(dir, { recursive: true, force: true });
});

it("starts on an empty path with only the two STRICT account tables and v1 indexes", async () => {
  const path = databaseFile("nested/app.sqlite");
  const app = await buildApp({ config: createTestConfig({ API_DB_PATH: path }) });
  try {
    await app.init();
    const db = new DatabaseSync(path, { readOnly: true });
    try {
      expect(db.prepare("PRAGMA user_version").get()).toEqual({ user_version: 1 });
      expect(
        db
          .prepare(
            "SELECT name, strict FROM pragma_table_list WHERE name NOT LIKE 'sqlite_%' ORDER BY name"
          )
          .all()
      ).toEqual([
        { name: "sessions", strict: 1 },
        { name: "users", strict: 1 }
      ]);
      expect(
        db
          .prepare(
            `
        SELECT tbl_name, group_concat(i.name ORDER BY i.seqno) AS columns
        FROM sqlite_schema s, pragma_index_info(s.name) i
        WHERE s.type = 'index' AND s.sql IS NOT NULL
        GROUP BY s.name ORDER BY columns
      `
          )
          .all()
      ).toEqual([
        { tbl_name: "users", columns: "created_at,id" },
        { tbl_name: "sessions", columns: "expires_at" },
        { tbl_name: "sessions", columns: "user_id" }
      ]);
    } finally {
      db.close();
    }
  } finally {
    await app.close();
  }
});

it("rolls back all schema changes if the final version update fails", () => {
  const path = databaseFile();
  const db = new DatabaseSync(path);
  try {
    db.setAuthorizer((action, name, value) =>
      action === constants.SQLITE_PRAGMA && name === "user_version" && value === "1"
        ? constants.SQLITE_DENY
        : constants.SQLITE_OK
    );
    expect(() => migrateDatabase(db)).toThrow(/not authorized/);
    expect(db.isTransaction).toBe(false);
  } finally {
    db.close();
  }
  const check = new DatabaseSync(path, { readOnly: true });
  try {
    expect(check.prepare("PRAGMA user_version").get()).toEqual({ user_version: 0 });
    expect(check.prepare("SELECT name FROM sqlite_schema").all()).toEqual([]);
  } finally {
    check.close();
  }
});

const insertUser = `INSERT INTO users (id, username, username_key, password_hash, created_at, updated_at)
  VALUES ('one', 'First', 'first', 'fixture', 1, 1)`;
const insertSession = "INSERT INTO sessions VALUES ('sample', 'one', 1, 1, 10)";

it("preserves accounts and sessions when an API using the same file restarts", async () => {
  const path = databaseFile();
  const db = openDatabase(path);
  try {
    db.exec(insertUser);
    db.exec(insertSession);
  } finally {
    db.close();
  }
  const app = await buildApp({ config: createTestConfig({ API_DB_PATH: path }) });
  try {
    await app.init();
    const check = new DatabaseSync(path, { readOnly: true });
    try {
      expect(check.prepare("SELECT id, enabled, version, display_name FROM users").all()).toEqual([
        { id: "one", enabled: 1, version: 1, display_name: null }
      ]);
      expect(check.prepare("SELECT user_id FROM sessions").all()).toEqual([{ user_id: "one" }]);
    } finally {
      check.close();
    }
  } finally {
    await app.close();
  }
});

it("allows simultaneous processes to initialize a single empty file", async () => {
  const path = databaseFile();
  const moduleUrl = new URL("../src/database.ts", import.meta.url).href;
  const start = () =>
    promisify(execFile)(process.execPath, [
      "--input-type=module",
      "--eval",
      "const { openDatabase } = await import(process.argv[1]); openDatabase(process.argv[2]).close();",
      moduleUrl,
      path
    ]);
  await Promise.all([start(), start(), start()]);
  const db = new DatabaseSync(path, { readOnly: true });
  try {
    expect(db.prepare("PRAGMA user_version").get()).toEqual({ user_version: 1 });
    expect(db.prepare("SELECT * FROM users").all()).toEqual([]);
  } finally {
    db.close();
  }
});

it.each([
  ["renamed task database", "CREATE TABLE tasks(id TEXT); INSERT INTO tasks VALUES ('record')"],
  ["unrelated database", "CREATE TABLE inventory(id INTEGER); INSERT INTO inventory VALUES (7)"],
  ["foreign application", "PRAGMA application_id = 100"],
  ["future version", "PRAGMA user_version = 2"],
  ["unsupported version", "PRAGMA user_version = -1"],
  [
    "unrecognized v1",
    "CREATE TABLE users(id TEXT); CREATE TABLE sessions(id TEXT); PRAGMA user_version = 1"
  ]
])("refuses to start with %s without modifying the file", async (_, sql) => {
  const path = databaseFile();
  const db = new DatabaseSync(path);
  db.exec(sql);
  db.close();
  const before = readFileSync(path);
  const config = createTestConfig({ API_DB_PATH: path });
  await expect(buildApp({ config }).then((app) => app.close())).rejects.toThrow(/database/i);
  expect(readFileSync(path).equals(before)).toBe(true);
});

it("rejects mixed v1 and task tables without touching the file", () => {
  const path = databaseFile();
  const db = openDatabase(path);
  db.exec("CREATE TABLE tasks(id TEXT)");
  db.close();
  const before = readFileSync(path);
  expect(() => openDatabase(path).close()).toThrow(/database/i);
  expect(readFileSync(path).equals(before)).toBe(true);
});

it("never creates a new file at the retired path", () => {
  const path = databaseFile("tasks.sqlite");
  expect(() => openDatabase(path).close()).toThrow(/tasks\.sqlite/);
  expect(existsSync(path)).toBe(false);
});

it.each([
  ["direct", undefined],
  ["symlink", symlinkSync],
  ["hard link", linkSync]
] as const)("rejects a %s reference to the empty legacy file", (_, link) => {
  const legacy = databaseFile("tasks.sqlite");
  const path = link ? databaseFile() : legacy;
  writeFileSync(legacy, "");
  link?.(legacy, path);
  expect(() => openDatabase(path).close()).toThrow(/database/i);
  expect(readFileSync(legacy).length).toBe(0);
});

it("fails to start with a read-only v1 file", () => {
  const path = databaseFile();
  openDatabase(path).close();
  chmodSync(path, 0o444);
  try {
    expect(() => openDatabase(path).close()).toThrow(/read.?only|writable/i);
  } finally {
    chmodSync(path, 0o600);
  }
});

it("enables foreign keys before migration and enforces the user and session constraints", () => {
  const db = new DatabaseSync(":memory:", { enableForeignKeyConstraints: false });
  try {
    migrateDatabase(db);
    expect(db.prepare("PRAGMA foreign_keys").get()).toEqual({ foreign_keys: 1 });
    expect(() => db.exec(insertSession)).toThrow(/foreign key/i);
    db.exec(insertUser);
    expect(() => db.exec(insertUser.replace("'one'", "'two'"))).toThrow(/unique.*username_key/i);
    expect(() => db.exec("UPDATE users SET enabled = 2")).toThrow(/check/i);
    db.exec(insertSession);
    db.exec("DELETE FROM users");
    expect(db.prepare("SELECT * FROM sessions").all()).toEqual([]);
  } finally {
    db.close();
  }
});

it("keeps the count and page on one snapshot while another connection commits", () => {
  const path = databaseFile();
  const reader = openDatabase(path);
  const writer = openDatabase(path);
  try {
    reader.exec("PRAGMA journal_mode = WAL");
    writer.exec(insertUser);
    const page = readTransaction(reader, () => {
      const total = reader.prepare("SELECT count(*) AS total FROM users").get()?.total;
      writer.exec("DELETE FROM users");
      const items = reader.prepare("SELECT id FROM users LIMIT 20").all();
      return { total, items };
    });
    expect(page).toEqual({ total: 1, items: [{ id: "one" }] });
    expect(reader.prepare("SELECT id FROM users").all()).toEqual([]);
  } finally {
    writer.close();
    reader.close();
  }
});

it("keeps committed data and the schema version after a failed write transaction", () => {
  const db = openDatabase(":memory:");
  try {
    db.exec(insertUser);
    db.exec(insertSession);
    expect(() =>
      writeTransaction(db, () => {
        db.exec("DELETE FROM users");
        db.exec("PRAGMA user_version = 2");
        db.exec(insertSession);
      })
    ).toThrow(/foreign key/i);
    expect(db.isTransaction).toBe(false);
    expect(db.prepare("PRAGMA user_version").get()).toEqual({ user_version: 1 });
    expect(db.prepare("SELECT id FROM users").all()).toEqual([{ id: "one" }]);
    expect(db.prepare("SELECT user_id FROM sessions").all()).toEqual([{ user_id: "one" }]);
  } finally {
    db.close();
  }
});
