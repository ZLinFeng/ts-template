import { createMemoryHistory, RouterProvider } from "@tanstack/react-router";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { describe, expect, it } from "vitest";
import { PROJECT_NAME } from "@/app/brand";
import { createAppRouter } from "@/app/router";
import { admin } from "../mocks/handlers";
import { server } from "../mocks/server";

function openPage(entry = "/") {
  server.use(
    http.get("*/api/auth/me", () => HttpResponse.json(admin)),
    http.get("*/api/users", () => HttpResponse.json({ items: [], total: 0, page: 1, pageSize: 20 }))
  );
  const history = createMemoryHistory({ initialEntries: [entry] });
  render(<RouterProvider router={createAppRouter(history)} />);
  return { history, user: userEvent.setup() };
}

describe("Sidebar-07", () => {
  it("首页展示账号概览和官网菜单，切换团队不改变地址或历史", async () => {
    const { history, user } = openPage();
    await expectHome();
    expect(screen.getByRole("region", { name: "当前账号" })).toBeVisible();
    const teams = screen.getByRole("button", { name: /Acme Inc/ });
    expect(teams).toHaveTextContent("Enterprise");
    expect(screen.getByText("Platform")).toBeVisible();
    expect(screen.getByRole("button", { name: "Playground" })).toHaveAttribute(
      "aria-expanded",
      "true"
    );
    expect(screen.getByRole("link", { name: "History" })).toBeVisible();
    expect(screen.getByRole("link", { name: "Design Engineering" })).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Models" }));
    expect(screen.getByRole("link", { name: "Genesis" })).toBeVisible();

    await user.click(teams);
    expect(screen.getByRole("menuitem", { name: /Acme Inc/ })).toBeVisible();
    expect(screen.getByRole("menuitem", { name: /Evil Corp/ })).toBeVisible();
    expect(screen.getByRole("menuitem", { name: "Add team" })).toBeVisible();
    await user.click(screen.getByRole("menuitem", { name: /Acme Corp/ }));
    expect(screen.getByRole("button", { name: /Acme Corp/ })).toHaveTextContent("Startup");
    expect(history.location.href).toBe("/");
    expect(history.length).toBe(1);
  });

  it("Projects 的更多操作菜单可用 Escape 关闭并恢复焦点", async () => {
    const { history, user } = openPage();
    const project = await screen.findByRole("link", { name: "Design Engineering" });
    expect(screen.getByText("Projects")).toBeVisible();
    const more = within(project.closest("li")!).getByRole("button", { name: "More" });
    await user.click(more);
    expect(screen.getByRole("menuitem", { name: "View Project" })).toBeVisible();
    expect(screen.getByRole("menuitem", { name: "Share Project" })).toBeVisible();
    expect(screen.getByRole("menuitem", { name: "Delete Project" })).toBeVisible();
    await user.keyboard("{Escape}");
    await waitFor(() => expect(more).toHaveFocus());
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    expect(history.location.href).toBe("/");
  });

  it("Users 页的账户菜单展示真实身份，Account 返回首页", async () => {
    const { history, user } = openPage("/auth/users");
    await expectUsers();
    const account = screen.getByRole("button", { name: "账户菜单" });
    expect(account).toHaveTextContent(admin.username);
    expect(account).toHaveTextContent("管理员");
    await user.click(account);
    expect(within(screen.getByRole("menu")).getByText(admin.username)).toBeVisible();
    expect(screen.getByRole("menuitem", { name: "Upgrade to Pro" })).toBeVisible();
    expect(screen.getByRole("menuitem", { name: "Billing" })).toBeVisible();
    expect(screen.getByRole("menuitem", { name: "Notifications" })).toBeVisible();
    expect(screen.getByRole("menuitem", { name: "Log out" })).toBeVisible();
    await user.click(screen.getByRole("menuitem", { name: "Account" }));
    await expectHome();
    expect(history.location.href).toBe("/");
    expect(screen.getByRole("button", { name: "账户菜单" })).toHaveTextContent(admin.username);
  });
});

describe("管理员导航", () => {
  it("Auth 仅切换分组，可用回车和空格操作且不写入浏览历史", async () => {
    const { history, user } = openPage();
    const auth = await screen.findByRole("button", { name: "Auth" });
    expect(auth).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("link", { name: "Users" })).not.toBeInTheDocument();
    auth.focus();
    await user.keyboard("{Enter}");
    expect(auth).toHaveAttribute("aria-expanded", "true");
    const users = screen.getByRole("link", { name: "Users" });
    expect(users).toHaveAttribute("href", "/auth/users");
    expect(users).not.toHaveAttribute("aria-current");
    await user.keyboard(" ");
    expect(auth).toHaveFocus();
    expect(auth).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("link", { name: "Users" })).not.toBeInTheDocument();
    expect(history.location.href).toBe("/");
    expect(history.length).toBe(1);
  });

  it("二级链接、品牌、后退与前进同步更新标题、面包屑和选中项", async () => {
    const { history, user } = openPage();
    await user.click(await screen.findByRole("button", { name: "Auth" }));
    await user.tab();
    const users = screen.getByRole("link", { name: "Users" });
    expect(users).toHaveFocus();
    await user.keyboard("{Enter}");
    await expectUsers();
    expect(history.location.pathname).toBe("/auth/users");
    expect(history.length).toBe(2);
    expect(screen.getByRole("button", { name: "账户菜单" })).toHaveTextContent(admin.username);

    await user.click(screen.getByRole("link", { name: PROJECT_NAME }));
    await expectHome();
    expect(history.location.href).toBe("/");
    act(() => history.back());
    await expectUsers();
    act(() => history.forward());
    await expectHome();
  });

  it("直接打开带查询条件的 Users 时自动展开并选中", async () => {
    openPage("/auth/users?q=demo&enabled=true");
    await expectUsers();
  });

  it("收起后仍可用 Auth 图标展开分组，保持当前地址和历史记录", async () => {
    const { user, history } = openPage();
    await user.click(await screen.findByRole("button", { name: "收起导航" }));
    expect(screen.getByRole("button", { name: "打开导航" })).toHaveAttribute(
      "aria-expanded",
      "false"
    );
    expect(screen.getByRole("link", { name: "首页" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("button", { name: "账户菜单" })).toBeEnabled();

    await user.click(screen.getByRole("button", { name: "Auth" }));
    expect(screen.getByRole("button", { name: "收起导航" })).toHaveAttribute(
      "aria-expanded",
      "true"
    );
    expect(screen.getByRole("button", { name: "Auth" })).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByRole("link", { name: "Users" })).toBeVisible();
    expect(history.location.href).toBe("/");
    expect(history.length).toBe(1);
  });

  it("手机抽屉支持键盘导航、重新打开时恢复选中项，Escape 后焦点返回触发按钮", async () => {
    const desktopWidth = window.innerWidth;
    Object.assign(window, { innerWidth: 390 });
    try {
      const { user } = openPage();
      const trigger = await screen.findByRole("button", { name: "打开导航" });
      expect(screen.queryByRole("navigation", { name: "主导航" })).not.toBeInTheDocument();
      await user.tab();
      expect(trigger).toHaveFocus();
      await user.keyboard("{Enter}");
      const dialog = within(await screen.findByRole("dialog", { name: "主导航" }));
      const auth = dialog.getByRole("button", { name: "Auth" });
      auth.focus();
      await user.keyboard(" ");
      await user.tab();
      expect(dialog.getByRole("link", { name: "Users" })).toHaveFocus();
      await user.keyboard("{Enter}");
      expect(await screen.findByRole("heading", { name: "Users" })).toBeVisible();
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      const reopen = screen.getByRole("button", { name: "打开导航" });
      await user.click(reopen);
      const selected = within(screen.getByRole("dialog", { name: "主导航" }));
      expect(selected.getByRole("link", { name: "Users" })).toHaveAttribute("aria-current", "page");
      await user.keyboard("{Escape}");
      await waitFor(() => expect(reopen).toHaveFocus());
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      await user.click(reopen);
      await user.click(screen.getByRole("link", { name: PROJECT_NAME }));
      await expectHome();
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    } finally {
      Object.assign(window, { innerWidth: desktopWidth });
    }
  });
});

async function expectUsers() {
  const main = within(await screen.findByRole("main"));
  expect(await main.findByRole("heading", { name: "Users", level: 1 })).toBeVisible();
  expect(document.title).toBe(`Users · ${PROJECT_NAME}`);
  const breadcrumb = within(screen.getByRole("navigation", { name: "面包屑" }));
  expect(breadcrumb.getByText("Auth")).toBeVisible();
  expect(breadcrumb.getByText("Users")).toHaveAttribute("aria-current", "page");
  expect(screen.getByRole("button", { name: "Auth" })).toHaveAttribute("aria-expanded", "true");
  expect(screen.getByRole("link", { name: "Users" })).toHaveAttribute("aria-current", "page");
}

async function expectHome() {
  expect(await screen.findByRole("heading", { name: "首页", level: 1 })).toBeVisible();
  expect(document.title).toBe(`首页 · ${PROJECT_NAME}`);
  expect(screen.getByRole("navigation", { name: "面包屑" })).toHaveTextContent("首页");
  expect(screen.queryByRole("link", { name: "Users", current: "page" })).not.toBeInTheDocument();
}
