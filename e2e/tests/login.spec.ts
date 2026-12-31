import { localWeb } from "../support/environment.ts";
import { test, expect } from "../support/fixtures.ts";
import { checkPage, homeLink } from "../support/pages.ts";

for (const viewport of [
  { width: 1440, height: 900 },
  { width: 390, height: 844 }
]) {
  const size = `${viewport.width}x${viewport.height}`;
  test(`独立登录页 ${size} 可用键盘操作，无水平溢出`, async ({ page }, testInfo) => {
    await page.setViewportSize(viewport);
    await page.goto("/login");
    await checkPage(page, "登录");
    const username = page.getByLabel("用户名", { exact: true });
    const password = page.getByLabel("密码", { exact: true });
    const submit = page.getByRole("button", { name: "登录" });
    await expect(page.locator("input, button, a, aside")).toHaveCount(3);
    await expect(username).toHaveAttribute("type", "text");
    await expect(password).toHaveAttribute("type", "password");
    await expect(username).toHaveValue("");
    await expect(password).toHaveValue("");
    await expect(submit).toBeInViewport();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true
    );
    await page.screenshot({ path: testInfo.outputPath(`login-${size}.png`) });

    for (const control of [username, password, submit]) {
      await page.keyboard.press("Tab");
      await expect(control).toBeFocused();
      expect(await control.evaluate((el) => el.matches(":focus-visible"))).toBe(true);
    }
  });
}

test("首位管理员登录、刷新、重启 API、退出及后退", async ({ page, api, login }, testInfo) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const observed: string[] = [];
  const paths: string[] = [];
  page.on("request", (request) => {
    observed.push(request.url());
    paths.push(new URL(request.url()).pathname);
  });
  page.on("framenavigated", (frame) => observed.push(frame.url()));
  page.on("console", (message) => observed.push(message.text()));

  const submit = page.getByRole("button", { name: "登录", exact: true });
  const input = page.getByLabel("密码", { exact: true });
  const identity = page.getByText(api.username, { exact: true });
  const account = page.getByRole("button", { name: "账户菜单" });
  async function checkHome() {
    await checkPage(page, "首页");
    await expect(homeLink(page)).toHaveAttribute("href", "/");
    await expect(homeLink(page)).toBeVisible();
    await expect(account.getByText(api.username, { exact: true })).toBeVisible();
    expect(page.url() === localWeb + "/").toBe(true);
    observed.push(
      await page.evaluate(() =>
        JSON.stringify([localStorage, sessionStorage, document.cookie, document.body.innerText])
      )
    );
  }

  await page.goto("/");
  await checkPage(page, "登录");
  expect(new URL(page.url()).pathname === "/login").toBe(true);
  await expect(identity).toHaveCount(0);
  await submit.click();
  await expect(page.getByText("请输入用户名")).toBeVisible();
  await expect(page.getByText("请输入密码")).toBeVisible();
  expect(paths.includes("/api/auth/login")).toBe(false);

  const wrong = await login("wrong-password");
  observed.push(await wrong.text());
  await expect(page.getByRole("alert")).toHaveText("用户名或密码错误");
  expect((await page.context().cookies()).length).toBe(0);

  const success = await login();
  observed.push(await success.text());
  const cookies = await page.context().cookies();
  expect(cookies.length).toBe(1);
  const [cookie] = cookies;
  expect(cookie.name).toBe("session");
  expect(cookie.value.length).toBeGreaterThan(0);
  expect(cookie.httpOnly).toBe(true);
  expect(cookie.sameSite).toBe("Lax");
  expect(cookie.path).toBe("/");
  expect(cookie.secure).toBe(false);
  expect(/;\s*domain=/i.test((await success.headerValue("set-cookie")) ?? "")).toBe(false);
  await checkHome();
  await page.screenshot({
    path: testInfo.outputPath("home-1440x900.png"),
    mask: [identity, page.getByRole("region", { name: "当前账号" }).getByRole("heading")],
    maskColor: "#64748b"
  });

  async function reload() {
    const response = page.waitForResponse("/api/auth/me");
    await page.reload();
    const current = await response;
    expect(current.status()).toBe(200);
    observed.push(await current.text());
    await checkHome();
  }
  await reload();
  await api.restart();
  await reload();

  // 新增一条真实受保护的历史记录，以免后退只停留在当前页。
  await page.goto("/login");
  await checkHome();
  // 用相同的 Cookie 和请求分别验证退出前后，防止重放请求本身无效造成误判。
  async function replay() {
    const response = await fetch(localWeb + "/api/auth/me", {
      headers: { Cookie: `${cookie.name}=${cookie.value}` },
      redirect: "error"
    });
    observed.push(await response.text());
    return response.status;
  }
  expect(await replay()).toBe(200);
  const item = page.getByRole("menuitem", { name: "Log out" });
  await account.press("Enter");
  await expect(item).toBeVisible();
  await page.keyboard.press("End");
  await expect(item).toBeFocused();
  const logout = page.waitForResponse("/api/auth/logout");
  await page.keyboard.press("Enter");
  expect((await logout).status()).toBe(204);
  await checkPage(page, "登录");
  expect((await page.context().cookies()).length).toBe(0);
  expect(await replay()).toBe(401);
  const back = page.waitForResponse("/api/auth/me");
  await page.goBack();
  expect((await back).status()).toBe(401);
  await checkPage(page, "登录");
  await expect(identity).toHaveCount(0);
  await expect(account).toHaveCount(0);
  await expect(item).toHaveCount(0);
  expect((await input.inputValue()) === "").toBe(true);

  expect(paths.some((path) => path.startsWith("/api/tasks"))).toBe(false);
  expect(
    observed.some((text) => api.secrets.some((secret) => text.includes(secret))),
    "URL、响应、浏览器存储或控制台出现敏感数据"
  ).toBe(false);
});
