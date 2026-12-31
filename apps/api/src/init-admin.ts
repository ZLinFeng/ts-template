import { randomUUID } from "node:crypto";
import { createInterface } from "node:readline";
import { loadConfig } from "./config/index.ts";
import { openDatabase, writeTransaction } from "./database.ts";
import { hashPassword, InvalidPasswordError, parseUsername } from "./features/auth/credentials.ts";

class InitAdminError extends Error {}

async function readPassword() {
  if (process.stdin.isTTY) {
    // readline 在终端模式下关闭回显。不提供输出流，也不保留历史。
    const terminal = createInterface({ input: process.stdin, terminal: true, historySize: 0 });
    try {
      process.stderr.write("管理员密码（输入时隐藏）：");
      for await (const line of terminal) return line;
      throw new InitAdminError("已取消管理员初始化。");
    } finally {
      terminal.close();
      process.stderr.write("\n");
    }
  }
  let input = "";
  for await (const chunk of process.stdin.setEncoding("utf8")) {
    input += chunk;
    // 每个码点最多两个 UTF-16 码元，另允许一个 CRLF。
    if (input.length > 128 * 2 + 2) throw new InitAdminError("密码过长。");
  }
  const password = input.replace(/\r?\n$/, "");
  if (/[\r\n]/.test(password)) throw new InitAdminError("标准输入只接受一行密码。");
  return password;
}

async function main() {
  if (process.argv.length !== 3) {
    throw new InitAdminError("用法：init-admin <用户名>。密码仅从标准输入读取。");
  }
  const user = parseUsername(process.argv[2]);
  if (!user) throw new InitAdminError("用户名需为 3–32 位英文字母、数字、点、下划线或短横线。");
  const { database } = loadConfig();
  if (database.path === ":memory:") {
    throw new InitAdminError("管理员初始化需要可持久化的文件数据库，不能使用 :memory:。");
  }
  const hash = await hashPassword(await readPassword());
  const db = openDatabase(database.path);
  try {
    writeTransaction(db, () => {
      if (db.prepare("SELECT 1 FROM users LIMIT 1").get()) {
        throw new InitAdminError("已有用户，不能重复初始化管理员。");
      }
      const now = Date.now();
      db.prepare(
        `INSERT INTO users (id, username, username_key, password_hash, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?)`
      ).run(randomUUID(), user.username, user.usernameKey, hash, now, now);
    });
  } finally {
    db.close();
  }
}

try {
  await main();
  process.stdout.write("已创建首位管理员。\n");
} catch (error) {
  const message =
    error instanceof InitAdminError || error instanceof InvalidPasswordError
      ? error.message
      : "管理员初始化失败，请检查配置和账号数据库。";
  process.stderr.write(`${message}\n`);
  process.exitCode = 1;
}
