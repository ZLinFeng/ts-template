import { test, expect } from "../support/fixtures.ts";
import { checkPage, homeLink, teamSwitcher } from "../support/pages.ts";

test("Sidebar-07 的团队、平台分组、项目操作、图标折叠和账户菜单", async ({ page, login, api }) => {
  await page.setViewportSize({ width: 1366, height: 820 });
  await page.goto("/login");
  await login();
  await checkPage(page, "首页");
  const navigation = page.getByRole("navigation", { name: "主导航" });
  const teams = teamSwitcher(page);
  const playground = navigation.getByRole("button", { name: "Playground" });
  const project = page.getByRole("link", { name: "Design Engineering" });
  const account = page.getByRole("button", { name: "账户菜单" });
  await expect(teams).toContainText("Acme Inc");
  await expect(teams).toContainText("Enterprise");
  await expect(account).toContainText(api.username);
  await expect(account).toContainText("管理员");

  await teams.click();
  await expect(page.getByRole("menuitem", { name: /Evil Corp/ })).toBeVisible();
  await expect(page.getByRole("menuitem", { name: "Add team" })).toBeVisible();
  await page.getByRole("menuitem", { name: /Acme Corp/ }).click();
  await expect(teams).toContainText("Acme Corp.");
  await expect(teams).toContainText("Startup");
  await expect(navigation.getByText("Platform", { exact: true })).toBeVisible();
  await expect(playground).toHaveAttribute("aria-expanded", "true");
  await expect(navigation.getByRole("link", { name: "History" })).toBeVisible();
  await playground.press("Space");
  await expect(navigation.getByRole("link", { name: "History" })).toBeHidden();
  await navigation.getByRole("button", { name: "Models" }).press("Enter");
  await expect(navigation.getByRole("link", { name: "Genesis" })).toBeVisible();

  await project.hover();
  await navigation.getByRole("listitem").filter({ has: project }).getByRole("button").click();
  await expect(page.getByRole("menuitem")).toHaveText([
    "View Project",
    "Share Project",
    "Delete Project"
  ]);
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "收起导航" }).click();
  await expect(project).toBeHidden();
  await expect(navigation.getByRole("link", { name: "Genesis" })).toBeHidden();
  await playground.hover();
  await expect(page.getByRole("tooltip", { name: "Playground" })).toBeVisible();
  await playground.click();
  await expect(playground).toHaveAttribute("aria-expanded", "true");
  await expect(navigation.getByRole("link", { name: "History" })).toBeHidden();
  await page.getByRole("button", { name: "打开导航" }).click();
  await expect(navigation.getByRole("link", { name: "History" })).toBeVisible();
  await expect(project).toBeVisible();
  await expect(teams).toContainText("Acme Corp.");
  await page.getByRole("link", { name: "全部用户" }).click();
  await checkPage(page, "Users");
  await expect(page).toHaveURL("/auth/users");
  await account.click();
  await expect(page.getByRole("menuitem")).toHaveText([
    "Upgrade to Pro",
    "Account",
    "Billing",
    "Notifications",
    "Log out"
  ]);
  await page.getByRole("menuitem", { name: "Account", exact: true }).click();
  await checkPage(page, "首页");
  await expect(page).toHaveURL("/");
});

for (const mobile of [false, true]) {
  test(`${mobile ? "手机" : "桌面"}键盘导航、Users 选中与历史恢复`, async ({
    page,
    api,
    login
  }, testInfo) => {
    const drawer = page.getByRole("dialog", { name: "主导航" });
    const trigger = page.getByRole("button", { name: "打开导航" });
    const auth = page.getByRole("button", { name: "Auth" });
    const users = page.getByRole("link", { name: "Users" });
    const teams = teamSwitcher(page);
    const home = homeLink(page);
    const overview = page
      .getByRole("navigation", { name: "主导航" })
      .getByRole("link", { name: "首页" });
    const history = () => page.evaluate(() => [location.href, window.history.length]);
    async function checkUsers() {
      await checkPage(page, "Users");
      await expect(page).toHaveURL("/auth/users");
      await expect(drawer).toHaveCount(0);
      const trail = page.getByRole("navigation", { name: "面包屑" });
      await expect(trail.getByText("Users", { exact: true })).toBeVisible();
      await expect(trail.getByText("Auth", { exact: true })).toBeVisible({ visible: !mobile });
      await expect(page.getByRole("table", { name: "用户列表" })).toBeVisible();
      if (mobile) await trigger.press("Enter");
      await expect(auth).toHaveAttribute("aria-expanded", "true");
      await expect(users).toHaveAttribute("aria-current", "page");
    }

    await page.setViewportSize(mobile ? { width: 390, height: 844 } : { width: 1440, height: 900 });
    await page.goto("/login?redirect=%2Ftasks");
    await login();
    await checkPage(page, "首页");
    await expect(page).toHaveURL("/");
    await expect(page.getByRole("navigation", { name: "面包屑" })).toHaveText("首页");
    const before = await history();
    await page.keyboard.press("Tab");
    if (mobile) {
      await expect(trigger).toBeFocused();
      await page.keyboard.press("Enter");
      await expect(drawer).toBeVisible();
    }
    await expect(teams).toBeFocused();
    await home.focus();
    await expect(home).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(overview).toBeFocused();
    await expect(overview).toHaveAttribute("aria-current", "page");
    await page.keyboard.press("Tab");
    await expect(auth).toBeFocused();
    await expect(users).toHaveCount(0);
    await page.keyboard.press("Enter");
    await expect(users).toBeVisible();
    await expect(users).not.toHaveAttribute("aria-current");
    expect(await history()).toEqual(before);
    await page.keyboard.press("Space");
    await expect(users).toHaveCount(0);
    expect(await history()).toEqual(before);
    await page.keyboard.press("Space");
    await page.keyboard.press("Tab");
    await expect(users).toBeFocused();
    await page.keyboard.press("Enter");
    await checkUsers();

    if (mobile) {
      const account = drawer.getByRole("button", { name: "账户菜单" });
      const identity = account.getByText(api.username, { exact: true });
      await expect(identity).toBeVisible();
      await page.screenshot({
        path: testInfo.outputPath("users-mobile.png"),
        animations: "disabled",
        mask: [identity],
        maskColor: "#64748b"
      });
      await account.press("Enter");
      await expect(page.getByRole("menuitem", { name: "Log out" })).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(account).toBeFocused();
      await page.keyboard.press("Escape");
      await expect(drawer).toHaveCount(0);
      await expect(trigger).toBeFocused();
      await page.keyboard.press("Enter");
      await expect(teams).toBeFocused();
      await auth.focus();
      await page.keyboard.press("Shift+Tab");
      await expect(overview).toBeFocused();
      await page.keyboard.press("Shift+Tab");
      await expect(home).toBeFocused();
    }
    await home.press("Enter");
    await checkPage(page, "首页");
    await expect(drawer).toHaveCount(0);
    await expect(page).toHaveURL("/");
    await page.goBack();
    await checkUsers();
    await page.reload();
    await checkUsers();
    await page.goForward();
    await checkPage(page, "首页");
    if (mobile) await trigger.press("Enter");
    await expect(auth).toHaveAttribute("aria-expanded", "false");
    await auth.press("Enter");
    await expect(users).toBeVisible();
    await expect(users).not.toHaveAttribute("aria-current");
  });
}

test("桌面折叠后保留图标导航，首页快捷入口保留用户状态筛选", async ({ page, login }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/login");
  await login();
  await checkPage(page, "首页");
  const navigation = page.getByRole("navigation", { name: "主导航" });
  const sidebar = page.locator('[data-slot="sidebar"]');
  const auth = navigation.getByRole("button", { name: "Auth" });
  const collapse = page.getByRole("button", { name: "收起导航" });
  const heading = page.getByRole("region", { name: "当前账号" }).getByRole("heading");
  await expect(heading).toBeVisible();
  // 宽屏的账号摘要标题应能在一行显示。
  expect(
    await heading.evaluate(
      (node) => node.clientHeight <= parseFloat(getComputedStyle(node).lineHeight) + 1
    )
  ).toBe(true);
  await collapse.click();
  await expect(sidebar).toHaveAttribute("data-collapsible", "icon");
  await expect(navigation).toBeVisible();
  await expect(navigation.getByRole("link", { name: "首页" })).toBeVisible();
  await expect(auth).toBeVisible();
  await expect(page.getByRole("button", { name: "账户菜单" })).toBeVisible();
  for (const [link, status] of [
    ["已启用用户", "true"],
    ["已停用用户", "false"],
    ["全部用户", ""]
  ]) {
    await page.getByRole("link", { name: link, exact: true }).click();
    await checkPage(page, "Users");
    await expect(page.getByRole("combobox", { name: "状态" })).toHaveValue(status);
    await expect(page.getByRole("table", { name: "用户列表" })).toBeVisible();
    await expect(sidebar).toHaveAttribute("data-state", "collapsed");
    await expect(navigation.getByRole("link", { name: "Users" })).toBeHidden();
    await page.goBack();
    await checkPage(page, "首页");
  }
  await auth.click();
  await expect(sidebar).toHaveAttribute("data-state", "expanded");
  await expect(auth).toHaveAttribute("aria-expanded", "true");
  await expect(navigation.getByRole("link", { name: "Users" })).toBeVisible();
  await expect(page).toHaveURL("/");
  await collapse.click();
  await page.getByRole("button", { name: "打开导航" }).click();
  await expect(sidebar).toHaveAttribute("data-state", "expanded");
  await expect(navigation.getByRole("link", { name: "首页" })).toHaveAttribute(
    "aria-current",
    "page"
  );
});

for (const signedIn of [false, true]) {
  test(`${signedIn ? "已登录" : "匿名"}直达和刷新无效地址，再返回首页`, async ({
    page,
    login
  }, testInfo) => {
    const tasks: string[] = [];
    page.on("request", (request) => {
      const path = new URL(request.url()).pathname;
      if (path.startsWith("/api/tasks")) tasks.push(path);
    });
    if (signedIn) {
      await page.goto("/login");
      await login();
      await checkPage(page, "首页");
    }
    for (const path of ["/tasks", "/tasks/123", "/missing/page"]) {
      await page.goto(path);
      await checkPage(page, "页面不存在");
      await expect(page).toHaveURL(path);
      await page.reload();
      await checkPage(page, "页面不存在");
      await expect(page).toHaveURL(path);
      if (!signedIn && path === "/tasks") {
        await page.screenshot({ path: testInfo.outputPath("not-found.png") });
      }
      await page.getByRole("link", { name: "返回首页" }).click();
      await checkPage(page, signedIn ? "首页" : "登录");
      expect(new URL(page.url()).pathname).toBe(signedIn ? "/" : "/login");
    }
    expect(tasks).toEqual([]);
  });
}
