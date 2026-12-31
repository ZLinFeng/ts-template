import { createHash, randomBytes } from "node:crypto";
import type { SQLOutputValue } from "node:sqlite";
import type { LoginInput, PublicUser } from "@best-ts/shared";
import { Inject, Injectable, UnauthorizedException } from "@nestjs/common";
import { DATABASE, writeTransaction, type Database } from "../../database.ts";
import { hashPassword, parseUsername, verifyPassword } from "./credentials.ts";

const IDLE_MS = 30 * 60_000;
const ABSOLUTE_MS = 8 * 60 * 60_000;

export function publicUser(row: Record<string, SQLOutputValue>): PublicUser {
  return {
    id: String(row.id),
    username: String(row.username),
    displayName: row.display_name === null ? null : String(row.display_name),
    enabled: row.enabled === 1,
    version: Number(row.version),
    createdAt: new Date(Number(row.created_at)).toISOString(),
    updatedAt: new Date(Number(row.updated_at)).toISOString()
  };
}

function digest(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

function invalidCredentials() {
  return new UnauthorizedException({ code: "INVALID_CREDENTIALS", message: "用户名或密码错误" });
}

@Injectable()
export class Sessions {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  private fallbackHash!: string;

  async onModuleInit() {
    // 在首次请求之前准备，未知或格式无效的用户名也走相同的 Argon2id 验证。
    this.fallbackHash = await hashPassword(randomBytes(32).toString("base64url"));
  }

  async login(input: LoginInput, previousToken: string | undefined) {
    const key = parseUsername(input.username)?.usernameKey;
    const account =
      key &&
      this.db
        .prepare("SELECT id, version, password_hash FROM users WHERE username_key = ?")
        .get(key);
    const hash = account ? String(account.password_hash) : this.fallbackHash;
    if (!(await verifyPassword(hash, input.password)) || !account) throw invalidCredentials();
    return writeTransaction(this.db, () => {
      // 密码校验期间账号可能被修改或删除，同名新账号不能继承旧身份。
      const current = this.db
        .prepare("SELECT * FROM users WHERE id = ? AND version = ? AND enabled = 1")
        .get(account.id, account.version);
      if (!current) throw invalidCredentials();
      this.revoke(previousToken);
      const token = randomBytes(32).toString("base64url");
      const now = Date.now();
      // 按最早失效时间索引清理，限制每次持有写锁的工作量。
      this.db
        .prepare(
          `DELETE FROM sessions WHERE token_hash IN (
        SELECT token_hash FROM sessions WHERE expires_at <= ? ORDER BY expires_at LIMIT 100
      )`
        )
        .run(now);
      this.db
        .prepare(
          `INSERT INTO sessions(token_hash, user_id, created_at, last_seen_at, expires_at)
          VALUES (?, ?, ?, ?, ?)`
        )
        .run(digest(token), current.id, now, now, now + IDLE_MS);
      return { token, user: publicUser(current) };
    });
  }

  revoke(token: string | undefined) {
    if (token) this.db.prepare("DELETE FROM sessions WHERE token_hash = ?").run(digest(token));
  }

  current(token: string | undefined) {
    if (!token) return;
    const tokenHash = digest(token);
    return writeTransaction(this.db, () => {
      const now = Date.now();
      const account = this.db
        .prepare(
          `SELECT u.*, s.expires_at, s.created_at AS issued_at, s.last_seen_at
        FROM users u JOIN sessions s ON s.user_id = u.id WHERE s.token_hash = ?`
        )
        .get(tokenHash);
      if (!account) return;
      if (account.enabled !== 1) {
        this.db.prepare("DELETE FROM sessions WHERE user_id = ?").run(account.id);
        return;
      }
      const deadline = Number(account.issued_at) + ABSOLUTE_MS;
      if (
        now >= Number(account.expires_at) ||
        now >= deadline ||
        now - Number(account.last_seen_at) >= IDLE_MS
      ) {
        this.revoke(token);
        return;
      }
      if (now > Number(account.last_seen_at)) {
        this.db
          .prepare("UPDATE sessions SET last_seen_at = ?, expires_at = ? WHERE token_hash = ?")
          .run(now, Math.min(now + IDLE_MS, deadline), tokenHash);
      }
      return publicUser(account);
    });
  }
}
