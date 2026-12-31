import { accessSync, constants, lstatSync, mkdirSync } from "node:fs";
import { basename, dirname } from "node:path";
import { DatabaseSync } from "node:sqlite";

export const DATABASE = Symbol("DATABASE");
export type Database = DatabaseSync;

const schemaV1 = [
  `CREATE TABLE users (
    id TEXT PRIMARY KEY,
    username TEXT NOT NULL,
    username_key TEXT NOT NULL UNIQUE,
    display_name TEXT,
    password_hash TEXT NOT NULL,
    enabled INTEGER NOT NULL DEFAULT 1 CHECK (enabled IN (0, 1)),
    version INTEGER NOT NULL DEFAULT 1,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  ) STRICT`,
  `CREATE TABLE sessions (
    token_hash TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at INTEGER NOT NULL,
    last_seen_at INTEGER NOT NULL,
    expires_at INTEGER NOT NULL
  ) STRICT`,
  "CREATE INDEX sessions_user_id ON sessions(user_id)",
  "CREATE INDEX sessions_expires_at ON sessions(expires_at)",
  "CREATE INDEX users_created_at_id ON users(created_at, id)"
];

/** 所有异步工作必须在进入事务前完成。 */
type TransactionWork<T> = () => T extends PromiseLike<unknown> ? never : T;

function transaction<T>(
  db: Database,
  begin: "BEGIN" | "BEGIN IMMEDIATE",
  operation: TransactionWork<T>
): T {
  db.exec(begin);
  try {
    const result = operation();
    db.exec("COMMIT");
    return result;
  } catch (error) {
    if (db.isTransaction) db.exec("ROLLBACK");
    throw error;
  }
}

/** 多个查询使用同一个读快照。 */
export function readTransaction<T>(db: Database, operation: TransactionWork<T>): T {
  return transaction(db, "BEGIN", operation);
}

/** 先取得写锁再读取条件。 */
export function writeTransaction<T>(db: Database, operation: TransactionWork<T>): T {
  return transaction(db, "BEGIN IMMEDIATE", operation);
}

export function migrateDatabase(db: Database) {
  db.exec("PRAGMA foreign_keys = ON");
  if (db.prepare("PRAGMA foreign_keys").get()?.foreign_keys !== 1) {
    throw new Error("Database foreign key enforcement is required");
  }

  writeTransaction(db, () => {
    const version = db.prepare("PRAGMA user_version").get()?.user_version;
    if (version !== 0 && version !== 1) {
      throw new Error(`Unsupported database version: ${version}`);
    }

    if (db.prepare("PRAGMA application_id").get()?.application_id !== 0) {
      throw new Error("Database belongs to another application");
    }

    if (version === 1) {
      // 版本号并不唯一，核对版本对应的完整业务结构，拒绝混合库和缺失约束的库。
      const rows = db.prepare("SELECT sql FROM sqlite_schema WHERE name NOT GLOB 'sqlite_*'").all();
      const schema = new Set(rows.map((row) => row.sql));
      if (schema.size !== schemaV1.length || !schemaV1.every((sql) => schema.has(sql))) {
        throw new Error("Unrecognized database schema for version 1");
      }
      return;
    }

    if (db.prepare("SELECT 1 FROM sqlite_schema LIMIT 1").get()) {
      throw new Error("Refusing to migrate a non-empty, unversioned database");
    }
    for (const sql of schemaV1) db.exec(sql);
    db.exec("PRAGMA user_version = 1");
  });
}

function prepareDatabasePath(path: string) {
  if (basename(path).toLowerCase() === "tasks.sqlite") {
    throw new Error("Refusing to open the retired tasks.sqlite database");
  }
  const file = lstatSync(path, { throwIfNoEntry: false });
  if (file && (!file.isFile() || file.nlink !== 1)) {
    throw new Error("Database must be a regular file without links");
  }
  if (file && (file.mode & 0o222) === 0) {
    throw new Error("Database file is read-only");
  }
  if (file) accessSync(path, constants.W_OK);
  mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
  accessSync(dirname(path), constants.W_OK);
}

export function openDatabase(path: string): Database {
  if (path !== ":memory:") prepareDatabasePath(path);
  const db = new DatabaseSync(path, { timeout: 5_000 });
  try {
    migrateDatabase(db);
    return db;
  } catch (error) {
    db.close();
    throw error;
  }
}
