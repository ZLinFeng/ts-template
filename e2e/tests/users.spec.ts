import { expect, test } from "../support/fixtures.ts";
import { checkPage } from "../support/pages.ts";

test("直达 Users、登录回跳、搜索分页、详情和退出后后退", async ({ page, api, login }, testInfo) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const identity = page.getByText(api.username, { exact: true });
  const table = page.getByRole("table", { name: "用户列表" });
  const names = table.getByRole("button", { name: /^qa_/ });
  const search = page.getByRole("searchbox", { name: "用户名" });
  const status = page.getByRole("combobox", { name: "状态" });
  const next = page.getByRole("button", { name: "下一页" });
  const detail = page.getByRole("dialog", { name: "用户详情" });
  const protectedData = identity
    .or(table)
    .or(detail)
    .or(page.getByText(/^qa_\d+$/));
  const requests: string[] = [];
  page.on("request", (request) => {
    const path = new URL(request.url()).pathname;
    if (path.startsWith("/api/users")) requests.push(path);
  });

  const target = "/auth/users?q=qa_&page=2";
  async function checkLastPage() {
    await checkPage(page, "Users");
    await expect(page).toHaveURL(target);
    await expect(search).toHaveValue("qa_");
    await expect(status).toHaveValue("");
    await expect(page.getByText("共 21 位用户")).toBeVisible();
    await expect(names).toHaveText(["qa_01"]);
    await expect(next).toBeDisabled();
  }
  async function checkAnonymous() {
    await checkPage(page, "登录");
    await expect(protectedData).toHaveCount(0);
    expect(requests).toEqual([]);
  }

  await page.goto(target);
  await checkAnonymous();
  await login();
  await checkLastPage();

  await status.selectOption({ label: "停用" });
  await expect(page).toHaveURL("/auth/users?q=qa_&enabled=false");
  await expect(page.getByText("共 10 位用户")).toBeVisible();
  await expect(table.getByText("停用")).toHaveCount(10);
  await page.goBack();
  await checkLastPage();
  await page.goForward();
  await expect(status).toHaveValue("false");
  await expect(table.getByText("停用")).toHaveCount(10);

  await search.fill("missing");
  await search.press("Enter");
  await expect(page.getByText("没有匹配的用户")).toBeVisible();
  await status.selectOption({ label: "全部状态" });
  await expect(page).toHaveURL("/auth/users?q=missing");
  await search.fill("qa_");
  await page.getByRole("button", { name: "搜索", exact: true }).click();
  await expect(page).toHaveURL("/auth/users?q=qa_");
  await expect(page.getByText("共 21 位用户")).toBeVisible();
  const firstPage = Array.from({ length: 20 }, (_, i) => `qa_${String(21 - i).padStart(2, "0")}`);
  await expect(names).toHaveText(firstPage);
  await expect(page.getByRole("link", { name: "Users" })).toHaveAttribute("aria-current", "page");
  await expect(identity).toBeVisible();
  await page.screenshot({
    path: testInfo.outputPath("users-desktop.png"),
    mask: [identity],
    maskColor: "#64748b"
  });
  await next.click();
  await checkLastPage();

  const result = page.waitForResponse("**/api/users/*");
  await names.click();
  const response = await result;
  expect(response.status()).toBe(200);
  expect(await response.headerValue("cache-control")).toBe("no-store");
  expect(Object.keys(await response.json()).sort()).toEqual([
    "createdAt",
    "displayName",
    "enabled",
    "id",
    "updatedAt",
    "username",
    "version"
  ]);
  await expect(detail.getByText("qa_01")).toBeVisible();
  await expect(detail.getByText("演示用户 01")).toBeVisible();
  await expect(detail.getByText("启用")).toBeVisible();
  await expect(detail.locator("time")).toHaveCount(2);
  await expect(detail.locator("time").first()).toHaveAttribute(
    "datetime",
    "2026-01-01T00:00:00.000Z"
  );
  await detail.screenshot({
    path: testInfo.outputPath("users-detail.png"),
    animations: "disabled",
    mask: [detail.getByText("qa_01"), detail.getByText("演示用户 01")],
    maskColor: "#64748b"
  });
  await detail.getByRole("button", { name: "关闭" }).click();
  await expect(names).toBeFocused();
  await page.reload();
  await checkLastPage();

  await page.getByRole("button", { name: "账户菜单" }).click();
  await page.getByRole("menuitem", { name: "Log out" }).click();
  await checkPage(page, "登录");
  requests.length = 0;
  // 后退时先检查等待鉴权的页面，再让真实请求继续，避免只检查最终登录页。
  let pendingCount: number | undefined;
  await page.route(
    "/api/auth/me",
    async (route) => {
      pendingCount = await protectedData.count();
      await route.continue();
    },
    { times: 1 }
  );
  const session = page.waitForResponse("/api/auth/me");
  await page.goBack();
  expect((await session).status()).toBe(401);
  expect(pendingCount).toBe(0);
  await checkAnonymous();
  for (const path of ["/api/users", new URL(response.url()).pathname]) {
    const denied = await page.request.get(path);
    expect(denied.status()).toBe(401);
    expect((await denied.text()).includes("qa_")).toBe(false);
  }
});
