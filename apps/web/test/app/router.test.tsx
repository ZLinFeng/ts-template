import { createMemoryHistory, RouterProvider } from "@tanstack/react-router";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HttpResponse, http } from "msw";
import { describe, expect, it, vi } from "vitest";
import { createAppRouter } from "@/app/router";
import { PROJECT_NAME } from "@/app/brand";
import { admin, anonymous } from "../mocks/handlers";
import { server } from "../mocks/server";

function openTab(entry: string) {
  const history = createMemoryHistory({ initialEntries: [entry] });
  const router = createAppRouter(history);
  const { container } = render(<RouterProvider router={router} />);
  return { history, view: within(container) };
}

function openPage(entry: string) {
  return openTab(entry).history;
}

async function selectLogout(view: ReturnType<typeof within> = screen) {
  const user = userEvent.setup();
  await user.click(await view.findByRole("button", { name: "账户菜单" }));
  // 菜单通过 Portal 挂在当前标签的渲染容器之外。
  await user.click(await screen.findByRole("menuitem", { name: "Log out" }));
}

function deferredResponse() {
  let finish!: () => void;
  const pending = new Promise<void>((resolve) => {
    finish = resolve;
  });
  return { pending, finish };
}

describe("文件路由", () => {
  it("匿名访问 /login 可以停留在独立登录页", async () => {
    const history = openPage("/login");

    expect(await screen.findByRole("button", { name: "登录" })).toBeVisible();
    expect(history.location.href).toBe("/login");
    expect(document.title).toBe(`登录 · ${PROJECT_NAME}`);
  });

  it("首页按服务端会话恢复已登录身份", async () => {
    server.use(http.get("*/api/auth/me", () => HttpResponse.json(admin)));
    const history = openPage("/");

    expect(await screen.findByText(admin.username)).toBeVisible();
    expect(history.location.href).toBe("/");
    expect(document.title).toBe(`首页 · ${PROJECT_NAME}`);
  });

  it("首页拒绝匿名访问并替换当前记录，保留站内回跳目标", async () => {
    const history = openPage("/");

    expect(await screen.findByRole("button", { name: "登录" })).toBeVisible();
    expect(history.location.pathname).toBe("/login");
    expect(new URLSearchParams(history.location.search).get("redirect")).toBe("/");
    expect(history.length).toBe(1);
  });

  it.each(["demo_User", "true", "12345678901234567890", "1e3", "null"])(
    "匿名直达 Users 先登录，再恢复文本查询 %s、状态与分页",
    async (q) => {
      let authenticated = false;
      const reads: string[] = [];
      server.use(
        http.get("*/api/auth/me", () => (authenticated ? HttpResponse.json(admin) : anonymous())),
        http.post("*/api/auth/login", () => {
          authenticated = true;
          return HttpResponse.json(admin);
        }),
        http.get("*/api/users", ({ request }) => {
          reads.push(request.url);
          return HttpResponse.json({
            items: [{ ...admin, id: "match", username: q, enabled: false }],
            total: 11,
            page: 2,
            pageSize: 10
          });
        })
      );

      const target = `/auth/users?q=${q}&enabled=false&page=2&pageSize=10`;
      const history = openPage(`${target}&unexpected=value`);
      const username = await screen.findByRole("textbox", { name: "用户名" });
      expect(history.location.pathname).toBe("/login");
      expect(new URLSearchParams(history.location.search).get("redirect")).toBe(target);
      expect(screen.queryByRole("navigation")).not.toBeInTheDocument();
      expect(screen.queryByRole("heading", { name: "Users" })).not.toBeInTheDocument();
      expect(reads).toHaveLength(0);

      const user = userEvent.setup();
      await user.type(username, admin.username);
      await user.type(screen.getByLabelText("密码"), "x".repeat(16));
      await user.click(screen.getByRole("button", { name: "登录" }));
      expect(await screen.findByRole("heading", { name: "Users" })).toBeVisible();
      expect(await screen.findByRole("button", { name: q })).toBeVisible();
      expect(Object.fromEntries(new URL(reads[0]).searchParams)).toEqual({
        q,
        enabled: "false",
        page: "2",
        pageSize: "10"
      });
      expect(history.location.href).toBe(target);
      expect(history.length).toBe(1);
    }
  );

  it.each(["/login", "/login?redirect=%2F", "/login?redirect=%2Fauth%2Fusers"])(
    "已有会话直接打开 %s 时替换登录记录返回首页",
    async (entry) => {
      server.use(http.get("*/api/auth/me", () => HttpResponse.json(admin)));
      const history = openPage(entry);

      expect(await screen.findByText(admin.username)).toBeVisible();
      expect(history.location.href).toBe("/");
      expect(history.length).toBe(1);
      expect(screen.queryByRole("button", { name: "登录" })).not.toBeInTheDocument();
    }
  );

  it("登录页普通聚焦保留输入，从往返缓存恢复时才复核有效会话并返回首页", async () => {
    const history = openPage("/login?redirect=%2Fauth%2Fusers");
    const username = await screen.findByRole("textbox", { name: "用户名" });
    await userEvent.type(username, "draft");
    server.use(http.get("*/api/auth/me", () => HttpResponse.json(admin)));
    fireEvent(window, new Event("focus"));
    fireEvent(window, new PageTransitionEvent("pageshow", { persisted: false }));
    await userEvent.type(username, "_name");
    expect(screen.getByRole("textbox", { name: "用户名" })).toHaveValue("draft_name");
    expect(history.location.pathname).toBe("/login");

    fireEvent(window, new PageTransitionEvent("pageshow", { persisted: true }));
    expect(await screen.findByText(admin.username)).toBeVisible();
    expect(history.location.href).toBe("/");
    expect(history.length).toBe(1);
    expect(screen.queryByRole("button", { name: "登录" })).not.toBeInTheDocument();
  });

  it.each([
    "https://example.org",
    "//example.org",
    "%2F%2Fexample.org",
    "/\\example.org",
    "/auth%2Fusers",
    "/auth/users/../login",
    "/auth/users#fragment",
    '"/auth/users"',
    "/missing",
    "/login",
    "/?redirect=//example.org"
  ])("丢弃非法回跳目标 %s", async (target) => {
    const history = openPage(`/login?redirect=${encodeURIComponent(target)}`);

    expect(await screen.findByRole("button", { name: "登录" })).toBeVisible();
    expect(history.location.href).toBe("/login");
  });

  it("回跳地址只保留有效且唯一的 Users 查询字段", async () => {
    const target = "/auth/users?q=one&q=two&enabled=true&page=0&pageSize=101&next=/login";
    const history = openPage(`/login?redirect=${encodeURIComponent(target)}`);
    expect(await screen.findByRole("button", { name: "登录" })).toBeVisible();
    expect(new URLSearchParams(history.location.search).get("redirect")).toBe(
      "/auth/users?enabled=true"
    );
  });

  it.each(["/", "/login"])("%s 校验会话时断网，保留地址并允许重试", async (entry) => {
    server.use(http.get("*/api/auth/me", () => HttpResponse.error()));
    const history = openPage(entry);

    expect(await screen.findByRole("alert")).toHaveTextContent("无法确认登录状态");
    expect(history.location.href).toBe(entry);
    expect(screen.queryByText(admin.username)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "登录" })).not.toBeInTheDocument();

    server.use(http.get("*/api/auth/me", () => HttpResponse.json(admin)));
    await userEvent.click(screen.getByRole("button", { name: "重试" }));
    expect(await screen.findByText(admin.username)).toBeVisible();
    expect(history.location.href).toBe("/");
  });

  it.each(["focus", "pageshow"])("%s 时重新校验，撤销后清除旧身份", async (event) => {
    server.use(http.get("*/api/auth/me", () => HttpResponse.json(admin)));
    const history = openPage("/");
    expect(await screen.findByText(admin.username)).toBeVisible();

    server.use(http.get("*/api/auth/me", anonymous));
    fireEvent(
      window,
      event === "pageshow" ? new PageTransitionEvent(event, { persisted: true }) : new Event(event)
    );

    expect(await screen.findByRole("button", { name: "登录" })).toBeVisible();
    expect(screen.queryByText(admin.username)).not.toBeInTheDocument();
    expect(history.location.pathname).toBe("/login");
  });

  it("进入浏览器往返缓存前同步清除身份，恢复后等复核通过才显示内容", async () => {
    server.use(http.get("*/api/auth/me", () => HttpResponse.json(admin)));
    openPage("/");
    expect(await screen.findByText(admin.username)).toBeVisible();

    act(() => {
      window.dispatchEvent(new PageTransitionEvent("pagehide", { persisted: true }));
      expect(screen.queryByText(admin.username)).not.toBeInTheDocument();
    });

    const session = deferredResponse();
    server.use(
      http.get("*/api/auth/me", async () => {
        await session.pending;
        return HttpResponse.json({ ...admin, id: "new-user", username: "new_user" });
      })
    );
    try {
      fireEvent(window, new PageTransitionEvent("pageshow", { persisted: true }));
      expect(screen.queryByText(admin.username)).not.toBeInTheDocument();
    } finally {
      session.finish();
    }
    expect(await screen.findByText("new_user")).toBeVisible();
  });

  it("重新核验身份期间隐藏上次数据，响应后只显示新身份", async () => {
    server.use(http.get("*/api/auth/me", () => HttpResponse.json(admin)));
    openPage("/");
    expect(await screen.findByText(admin.username)).toBeVisible();

    const session = deferredResponse();
    server.use(
      http.get("*/api/auth/me", async () => {
        await session.pending;
        return HttpResponse.json({ ...admin, id: "new-user", username: "new_user" });
      })
    );

    try {
      fireEvent(window, new Event("focus"));
      await waitFor(() => expect(screen.queryByText(admin.username)).not.toBeInTheDocument());
    } finally {
      session.finish();
    }
    expect(await screen.findByText("new_user")).toBeVisible();
  });

  it("另一标签登录成功后，已聚焦的 Users 隐藏旧数据并按复核结果切换账号", async () => {
    const login = openTab("/login");
    const user = userEvent.setup();
    const next = { ...admin, id: "next", username: "next_admin" };
    await user.type(await login.view.findByRole("textbox", { name: "用户名" }), next.username);
    await user.type(login.view.getByLabelText("密码"), "x".repeat(16));

    const submit = deferredResponse();
    const session = deferredResponse();
    let switched = false;
    server.use(
      http.post("*/api/auth/login", async () => {
        await submit.pending;
        switched = true;
        return HttpResponse.json(next);
      }),
      http.get("*/api/auth/me", async () => {
        if (!switched) return HttpResponse.json(admin);
        await session.pending;
        return HttpResponse.json(next);
      }),
      http.get("*/api/users", () => {
        const row = { ...admin, id: "row", username: switched ? "row_new" : "row_old" };
        return HttpResponse.json({ items: [row], total: 1, page: 1, pageSize: 20 });
      })
    );
    const target = "/auth/users?q=row";
    const users = openTab(target);
    try {
      expect(await users.view.findByText("row_old")).toBeVisible();
      await user.click(login.view.getByRole("button", { name: "登录" }));
      fireEvent(window, new Event("focus"));
      expect(await users.view.findByText("row_old")).toBeVisible();
      expect(users.view.getByText(admin.username)).toBeVisible();
      submit.finish();
      await waitFor(() => expect(users.view.queryByText(admin.username)).not.toBeInTheDocument());
      expect(users.view.queryByText("row_old")).not.toBeInTheDocument();
      expect(users.view.queryByRole("table")).not.toBeInTheDocument();
    } finally {
      submit.finish();
      session.finish();
    }
    expect(await users.view.findByText("row_new")).toBeVisible();
    expect(users.view.getByText(next.username)).toBeVisible();
    expect(users.history.location.href).toBe(target);
    expect(await login.view.findByText(next.username)).toBeVisible();
  });

  it("Users 复核会话时立即隐藏旧账号和列表，撤销后进入登录并保留筛选", async () => {
    const selected = { ...admin, id: "previous", username: "old_row" };
    server.use(
      http.get("*/api/auth/me", () => HttpResponse.json(admin)),
      http.get("*/api/users", () =>
        HttpResponse.json({ items: [selected], total: 1, page: 1, pageSize: 20 })
      )
    );
    const target = "/auth/users?q=old&enabled=true";
    const history = openPage(target);
    expect(await screen.findByText(selected.username)).toBeVisible();
    const session = deferredResponse();
    server.use(
      http.get("*/api/auth/me", async () => {
        await session.pending;
        return anonymous();
      })
    );

    try {
      fireEvent(window, new Event("focus"));
      expect(screen.queryByText(admin.username)).not.toBeInTheDocument();
      expect(screen.queryByText(selected.username)).not.toBeInTheDocument();
      expect(screen.queryByRole("table")).not.toBeInTheDocument();
    } finally {
      session.finish();
    }
    expect(await screen.findByRole("button", { name: "登录" })).toBeVisible();
    expect(history.location.pathname).toBe("/login");
    expect(new URLSearchParams(history.location.search).get("redirect")).toBe(target);
    expect(screen.queryByText(selected.username)).not.toBeInTheDocument();
  });

  it("从往返缓存恢复的 Users 仍能收到其他标签的退出通知，清空数据并保留筛选", async () => {
    const row = { ...admin, id: "row", username: "old_row" };
    let loggedIn = true;
    server.use(
      http.get("*/api/auth/me", () => (loggedIn ? HttpResponse.json(admin) : anonymous())),
      http.get("*/api/users", () =>
        HttpResponse.json({ items: [row], total: 1, page: 1, pageSize: 20 })
      ),
      http.post("*/api/auth/logout", () => {
        loggedIn = false;
        return new HttpResponse(null, { status: 204 });
      })
    );
    const target = "/auth/users?q=old";
    const users = openTab(target);
    expect(await users.view.findByText(row.username)).toBeVisible();
    fireEvent(window, new PageTransitionEvent("pagehide", { persisted: true }));
    expect(users.view.queryByText(row.username)).not.toBeInTheDocument();
    fireEvent(window, new PageTransitionEvent("pageshow", { persisted: true }));
    expect(await users.view.findByText(row.username)).toBeVisible();

    const home = openTab("/");
    await selectLogout(home.view);
    expect(await home.view.findByRole("button", { name: "登录" })).toBeVisible();
    expect(home.history.location.href).toBe("/login");
    expect(await users.view.findByRole("button", { name: "登录" })).toBeVisible();
    expect(users.view.queryByText(admin.username)).not.toBeInTheDocument();
    expect(users.view.queryByText(row.username)).not.toBeInTheDocument();
    expect(new URLSearchParams(users.history.location.search).get("redirect")).toBe(target);
  });

  it("浏览器没有 BroadcastChannel 时仍可登录、聚焦复核和退出", async () => {
    let active = false;
    let account = admin;
    server.use(
      http.get("*/api/auth/me", () => (active ? HttpResponse.json(account) : anonymous())),
      http.post("*/api/auth/login", () => {
        active = true;
        return HttpResponse.json(account);
      }),
      http.post("*/api/auth/logout", () => {
        active = false;
        return new HttpResponse(null, { status: 204 });
      })
    );
    const original = globalThis.BroadcastChannel;
    vi.stubGlobal("BroadcastChannel", undefined);
    try {
      openPage("/login");
      const user = userEvent.setup();
      await user.type(await screen.findByRole("textbox", { name: "用户名" }), admin.username);
      await user.type(screen.getByLabelText("密码"), "x".repeat(16));
      await user.click(screen.getByRole("button", { name: "登录" }));
      expect(await screen.findByText(admin.username)).toBeVisible();
      account = { ...admin, id: "next", username: "next_admin" };
      fireEvent(window, new Event("focus"));
      expect(await screen.findByText(account.username)).toBeVisible();
      await selectLogout();
      expect(await screen.findByRole("button", { name: "登录" })).toBeVisible();
    } finally {
      vi.stubGlobal("BroadcastChannel", original);
    }
  });

  it("退出期间重新聚焦，同一身份复核成功后仍禁止重复退出，失败后允许重试", async () => {
    const logout = deferredResponse();
    const session = deferredResponse();
    server.use(
      http.get("*/api/auth/me", () => HttpResponse.json(admin)),
      http.post("*/api/auth/logout", async () => {
        await logout.pending;
        return HttpResponse.error();
      })
    );
    openPage("/");
    await selectLogout();
    expect(screen.getByRole("button", { name: "账户菜单" })).toBeDisabled();

    server.use(
      http.get("*/api/auth/me", async () => {
        await session.pending;
        return HttpResponse.json(admin);
      })
    );
    try {
      fireEvent(window, new Event("focus"));
      await waitFor(() => expect(screen.queryByText(admin.username)).not.toBeInTheDocument());
      session.finish();
      expect(await screen.findByText(admin.username)).toBeVisible();
      expect(screen.getByRole("button", { name: "账户菜单" })).toBeDisabled();
    } finally {
      session.finish();
      logout.finish();
    }
    expect(await screen.findByRole("alert")).toHaveTextContent("退出登录失败，请重试");
    expect(screen.getByRole("button", { name: "账户菜单" })).toBeEnabled();
  });

  it.each(["/", "//example.org"])("登录成功后安全处理回跳目标 %s 并替换历史", async (target) => {
    const user = userEvent.setup();
    let authenticated = false;
    server.use(
      http.get("*/api/auth/me", () => (authenticated ? HttpResponse.json(admin) : anonymous())),
      http.post("*/api/auth/login", () => {
        authenticated = true;
        return HttpResponse.json(admin);
      })
    );
    const history = openPage(`/login?redirect=${encodeURIComponent(target)}`);
    await user.type(await screen.findByRole("textbox", { name: "用户名" }), admin.username);
    await user.type(screen.getByLabelText("密码"), "x".repeat(16));
    await user.click(screen.getByRole("button", { name: "登录" }));

    expect(await screen.findByText(admin.username)).toBeVisible();
    expect(history.location.href).toBe("/");
    expect(history.length).toBe(1);
  });
});
