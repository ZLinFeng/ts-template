import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { expect, test as base, type Response } from "@playwright/test";
import { apiPort, localWeb, remote } from "./environment.ts";

const cwd = new URL("../../apps/api/", import.meta.url);
const args = ["--conditions=development", "--import", "tsx"];

function seedUsers(path: string, admin: string) {
  const db = new DatabaseSync(path);
  try {
    // 只复制本轮随机密码的摘要，不将其读入测试代码或报告。
    const insert = db.prepare(
      `INSERT INTO users(id, username, username_key, display_name, enabled, created_at, updated_at, password_hash)
       SELECT ?, ?, lower(?), ?, ?, ?, ?, password_hash FROM users WHERE username = ?`
    );
    for (let day = 1; day <= 22; day++) {
      const suffix = String(day).padStart(2, "0");
      // qaX 的显示名含 qa_，防止误按显示名匹配或将下划线当作通配符。
      const username = day === 22 ? "qaX" : `qa_${suffix}`;
      const displayName = day === 22 ? "qa_" : `演示用户 ${suffix}`;
      const date = Date.UTC(2026, 0, day);
      insert.run(randomUUID(), username, username, displayName, day % 2, date, date, admin);
    }
  } finally {
    db.close();
  }
}

interface LocalApi {
  username: string;
  password: string;
  restart: () => Promise<void>;
  secrets: string[];
}

interface LoginFixture {
  login: (mode?: "wrong-password") => Promise<Response>;
}

export const test = base.extend<LoginFixture, { api: LocalApi }>({
  login: async ({ page, api }, use, testInfo) => {
    const { trace, screenshot, video } = testInfo.project.use;
    if (
      trace !== "off" ||
      screenshot !== "off" ||
      video !== "off" ||
      process.env.PWDEBUG ||
      process.env.DEBUG
    ) {
      throw new Error("记录或调试模式禁止输入凭据，请关闭相关选项后用 pnpm test:e2e 验证登录。");
    }

    await use(async (mode) => {
      const wrong = mode === "wrong-password";
      const password = wrong ? randomBytes(24).toString("base64url") : api.password;
      if (wrong) api.secrets.push(password);
      await page.getByLabel("用户名", { exact: true }).fill(api.username);
      const input = page.getByLabel("密码", { exact: true });
      // 定位器断言失败时可能附带页面快照，先等表单消失或清空错误密码。
      const [result] = await Promise.all([
        page.waitForResponse("/api/auth/login"),
        input
          .fill(password)
          .then(() =>
            wrong
              ? page.getByRole("button", { name: "登录", exact: true }).click()
              : input.press("Enter")
          )
      ]).catch(() => {
        throw new Error("登录提交失败");
      });
      expect(result.status()).toBe(wrong ? 401 : 200);
      await (wrong ? input.clear() : input.waitFor({ state: "detached" })).catch(() => {
        throw new Error("未完成登录表单处理");
      });
      for (const cookie of await page.context().cookies()) {
        api.secrets.push(cookie.value, createHash("sha256").update(cookie.value).digest("hex"));
      }
      expect(await result.headerValue("cache-control")).toBe("no-store");
      return result;
    });
  },
  api: [
    async ({ browserName }, use) => {
      if (remote) throw new Error("远程模式禁止初始化或启动 API。");
      const directory = await mkdtemp(join(tmpdir(), `e2e-auth-${browserName}-`));
      const env = {
        TMPDIR: directory,
        API_ENV: "test",
        API_CONFIG_DIR: directory,
        API_DB_PATH: join(directory, "app.sqlite"),
        API_PORT: String(apiPort),
        API_WEB_ORIGIN: localWeb
      };
      const username = "e2e-admin";
      const password = randomBytes(24).toString("base64url");
      const secrets = [password, "$argon2id$"];
      let logs = "";
      let server: ChildProcess | undefined;

      async function start() {
        const child = spawn(process.execPath, [...args, "src/index.ts"], {
          cwd,
          env,
          stdio: ["ignore", "pipe", "pipe"]
        });
        server = child;
        const offset = logs.length;
        child.stdout.on("data", (chunk) => {
          logs += chunk;
        });
        child.stderr.on("data", (chunk) => {
          logs += chunk;
        });
        // 只在子进程确实占用端口之后才访问，避免误连到其他本机 API。
        await expect
          .poll(
            () => {
              if (child.exitCode !== null || child.signalCode !== null) {
                throw new Error("隔离 API 启动失败，请检查 E2E_API_PORT 是否被占用。");
              }
              return logs.slice(offset).includes(`Server listening at http://127.0.0.1:${apiPort}`);
            },
            { timeout: 15_000 }
          )
          .toBe(true);
      }

      async function stop() {
        const child = server;
        if (!child || child.exitCode !== null || child.signalCode !== null) return;
        const closed = new Promise<void>((resolve) => child.once("close", () => resolve()));
        child.kill("SIGTERM");
        const timer = setTimeout(() => child.kill("SIGKILL"), 5000);
        await closed;
        clearTimeout(timer);
      }

      try {
        const init = spawnSync(process.execPath, [...args, "src/init-admin.ts", username], {
          cwd,
          env,
          input: password + "\n",
          encoding: "utf8",
          timeout: 15_000
        });
        logs += init.stdout + init.stderr;
        expect(init.status, "首位管理员必须通过标准输入初始化成功").toBe(0);
        seedUsers(env.API_DB_PATH, username);
        await start();
        await use({
          username,
          password,
          secrets,
          async restart() {
            await stop();
            await start();
          }
        });
      } finally {
        await stop();
        await rm(directory, { recursive: true, force: true });
        expect(
          secrets.some((secret) => logs.includes(secret)),
          "初始化或 API 日志包含敏感信息"
        ).toBe(false);
      }
    },
    { scope: "worker", auto: true }
  ]
});

export { expect };
