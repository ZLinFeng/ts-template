import { createMemoryHistory, RouterProvider } from "@tanstack/react-router";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HttpResponse, http } from "msw";
import { beforeEach, describe, expect, it } from "vitest";
import { PROJECT_NAME } from "@/app/brand";
import { createAppRouter } from "@/app/router";
import { admin, anonymous } from "../../mocks/handlers";
import { server } from "../../mocks/server";

const target = {
  ...admin,
  id: "selected-user",
  username: "qa_002",
  displayName: "测试账号",
  enabled: false
};

const result = { items: [target], total: 1, page: 1, pageSize: 20 };

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

function openUsers(entry = "/auth/users") {
  const history = createMemoryHistory({ initialEntries: [entry] });
  render(<RouterProvider router={createAppRouter(history)} />);
  return history;
}

describe("Users 文件路由", () => {
  beforeEach(() => {
    server.use(
      http.get("*/api/auth/me", () => HttpResponse.json(admin)),
      http.get("*/api/users", () => HttpResponse.json(result))
    );
  });

  it("登录后直达 Users 显示页面与品牌标题", async () => {
    openUsers();
    expect(await screen.findByRole("heading", { level: 1, name: "Users" })).toBeVisible();
    expect(document.title).toBe(`Users · ${PROJECT_NAME}`);
  });

  it("保留合法筛选和页码，清理未知参数", async () => {
    const history = openUsers("/auth/users?q=%20qa_%20&enabled=false&page=2&pageSize=10&other=x");
    await screen.findByRole("heading", { name: "Users" });
    expect(Object.fromEntries(new URLSearchParams(history.location.search))).toEqual({
      q: "qa_",
      enabled: "false",
      page: "2",
      pageSize: "10"
    });
  });

  it("按回车搜索用户名时去除两端空白，保留筛选和每页条数，回到第一页", async () => {
    const user = userEvent.setup();
    const history = openUsers("/auth/users?q=qa_&enabled=false&page=2&pageSize=10");
    const input = await screen.findByRole("searchbox", { name: "用户名" });
    expect(input).toHaveValue("qa_");
    expect(screen.getByRole("combobox", { name: "状态" })).toHaveValue("false");
    await user.clear(input);
    await user.type(input, " new_name {Enter}");
    await waitFor(() =>
      expect(new URLSearchParams(history.location.search).get("q")).toBe("new_name")
    );
    expect(Object.fromEntries(new URLSearchParams(history.location.search))).toEqual({
      q: "new_name",
      enabled: "false",
      pageSize: "10"
    });
  });

  it("更改状态立即从第一页筛选，可切回全部状态", async () => {
    const user = userEvent.setup();
    const history = openUsers("/auth/users?q=00123&page=2");
    await user.selectOptions(await screen.findByRole("combobox", { name: "状态" }), "true");
    await waitFor(() =>
      expect(new URLSearchParams(history.location.search).get("enabled")).toBe("true")
    );
    expect(history.location.href).toBe("/auth/users?q=00123&enabled=true");
    await user.selectOptions(await screen.findByRole("combobox", { name: "状态" }), "");
    await waitFor(() => expect(history.location.href).toBe("/auth/users?q=00123"));
  });

  it("重置清除用户名、状态和页码，保留每页条数", async () => {
    const history = openUsers("/auth/users?q=qa_&enabled=false&page=2&pageSize=10");
    await userEvent.click(await screen.findByRole("button", { name: "重置" }));
    await waitFor(() => expect(history.location.href).toBe("/auth/users?pageSize=10"));
    expect(await screen.findByRole("searchbox", { name: "用户名" })).toHaveValue("");
    expect(screen.getByRole("combobox", { name: "状态" })).toHaveValue("");
    expect(screen.queryByRole("button", { name: "重置" })).not.toBeInTheDocument();
  });

  it("刷新时沿用当前筛选条件，并在请求结束前禁用刷新按钮", async () => {
    const entry = "/auth/users?q=qa_&enabled=false";
    const history = openUsers(entry);
    await screen.findByRole("table");
    const gate = deferred<void>();
    const request = deferred<string>();
    server.use(
      http.get("*/api/users", async ({ request: current }) => {
        request.resolve(new URL(current.url).search);
        await gate.promise;
        return HttpResponse.json({ ...result, items: [{ ...target, displayName: "新显示名" }] });
      })
    );
    const refresh = screen.getByRole("button", { name: "刷新" });
    try {
      await userEvent.click(refresh);
      expect(await request.promise).toBe("?q=qa_&enabled=false");
      expect(refresh).toBeDisabled();
    } finally {
      gate.resolve();
    }
    expect(await screen.findByText("新显示名")).toBeVisible();
    expect(refresh).toBeEnabled();
    expect(history.location.href).toBe(entry);
    expect(history.length).toBe(1);
  });

  it("无效搜索词提示字符要求，修正后正常查询", async () => {
    const user = userEvent.setup();
    const history = openUsers("/auth/users?q=qa_");
    const input = await screen.findByRole("searchbox", { name: "用户名" });
    await user.type(input, "%");
    await user.click(screen.getByRole("button", { name: "搜索" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("32");
    expect(history.location.href).toBe("/auth/users?q=qa_");
    await user.clear(input);
    await user.type(input, "true{Enter}");
    await waitFor(() => expect(history.location.href).toBe("/auth/users?q=true"));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("刷新后按地址重新请求当前页，加载后显示用户表格和公开资料", async () => {
    const requestStarted = deferred<URLSearchParams>();
    const gate = deferred<void>();
    server.use(
      http.get("*/api/users", async ({ request }) => {
        requestStarted.resolve(new URL(request.url).searchParams);
        await gate.promise;
        return HttpResponse.json({ ...result, page: 2, pageSize: 10, total: 11 });
      })
    );
    openUsers("/auth/users?q=qa_&enabled=false&page=2&pageSize=10");
    try {
      expect(await screen.findByText("正在加载用户列表…")).toBeVisible();
      expect(Object.fromEntries(await requestStarted.promise)).toEqual({
        q: "qa_",
        enabled: "false",
        page: "2",
        pageSize: "10"
      });
    } finally {
      gate.resolve();
    }
    const table = within(await screen.findByRole("table", { name: "用户列表" }));
    expect(table.getByRole("button", { name: target.username })).toBeVisible();
    expect(table.getByText(target.displayName)).toBeVisible();
    expect(table.getByText("停用")).toBeVisible();
    expect(table.getByRole("columnheader", { name: "创建时间" })).toBeVisible();
    expect(table.getByRole("cell", { name: /2026/ }).querySelector("time")).toHaveAttribute(
      "datetime",
      target.createdAt
    );
  });

  it("按 20 + 1 翻页，前进和后退还原对应筛选和列表", async () => {
    const user = userEvent.setup();
    const first = Array.from({ length: 20 }, (_, index) => ({
      ...target,
      id: String(index),
      username: `qa_${index}`
    }));
    server.use(
      http.get("*/api/users", ({ request }) => {
        const params = new URL(request.url).searchParams;
        if (params.get("q") !== "qa_" || params.get("enabled") !== "false")
          return HttpResponse.error();
        const page = Number(params.get("page") ?? 1);
        return HttpResponse.json({
          items: page === 1 ? first : [target],
          page,
          pageSize: 20,
          total: 21
        });
      })
    );
    const history = openUsers("/auth/users?q=qa_&enabled=false");
    expect(await screen.findByText("共 21 位用户")).toBeVisible();
    expect(screen.getAllByRole("row")).toHaveLength(21);
    expect(screen.getByRole("button", { name: "上一页" })).toBeDisabled();
    await user.click(screen.getByRole("button", { name: "下一页" }));
    expect(await screen.findByRole("button", { name: target.username })).toBeVisible();
    expect(screen.getAllByRole("row")).toHaveLength(2);
    expect(screen.getByRole("button", { name: "下一页" })).toBeDisabled();
    expect(new URLSearchParams(history.location.search).get("page")).toBe("2");
    act(() => history.back());
    expect(await screen.findByRole("button", { name: "qa_0" })).toBeVisible();
    expect(screen.getByRole("combobox", { name: "状态" })).toHaveValue("false");
    act(() => history.forward());
    expect(await screen.findByRole("button", { name: target.username })).toBeVisible();
    await user.click(screen.getByRole("button", { name: "上一页" }));
    expect(await screen.findByRole("button", { name: "qa_0" })).toBeVisible();
  });

  it("搜索零匹配显示空结果，清空搜索可恢复", async () => {
    const user = userEvent.setup();
    server.use(
      http.get("*/api/users", ({ request }) =>
        HttpResponse.json(
          new URL(request.url).searchParams.get("q") === "none"
            ? { ...result, items: [], total: 0 }
            : result
        )
      )
    );
    openUsers();
    await user.type(await screen.findByRole("searchbox", { name: "用户名" }), "none{Enter}");
    expect(await screen.findByText("没有匹配的用户")).toBeVisible();
    expect(screen.queryByRole("button", { name: "重试" })).not.toBeInTheDocument();
    await user.clear(screen.getByRole("searchbox", { name: "用户名" }));
    await user.click(screen.getByRole("button", { name: "搜索" }));
    expect(await screen.findByRole("button", { name: target.username })).toBeVisible();
  });

  it.each([
    ["网络中断", HttpResponse.error(), "用户列表加载失败"],
    ["服务异常", new HttpResponse(null, { status: 500 }), "用户列表加载失败"],
    ["访问受限", new HttpResponse(null, { status: 403 }), "请求受限"]
  ] as const)("%s时提示错误，同条件重试成功", async (_, response, message) => {
    server.use(http.get("*/api/users", () => response, { once: true }));
    const history = openUsers("/auth/users?q=qa_");
    expect(await screen.findByRole("alert")).toHaveTextContent(message);
    expect(screen.queryByText("没有匹配的用户")).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "重试" }));
    expect(await screen.findByRole("button", { name: target.username })).toBeVisible();
    expect(history.location.href).toBe("/auth/users?q=qa_");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("点击用户名按 ID 读取最新详情，Escape 关闭并恢复焦点", async () => {
    const user = userEvent.setup();
    const gate = deferred<void>();
    const updatedAt = "2026-02-02T03:04:00Z";
    server.use(
      http.get(`*/api/users/${target.id}`, async () => {
        await gate.promise;
        return HttpResponse.json({
          ...target,
          displayName: "更新后的显示名",
          enabled: true,
          updatedAt
        });
      })
    );
    openUsers();
    const trigger = await screen.findByRole("button", { name: target.username });
    await user.click(trigger);
    const sheet = within(await screen.findByRole("dialog", { name: "用户详情" }));
    try {
      expect(sheet.getByText("正在加载用户详情…")).toBeVisible();
      expect(sheet.queryByText(target.displayName)).not.toBeInTheDocument();
    } finally {
      gate.resolve();
    }
    expect(await sheet.findByText("更新后的显示名")).toBeVisible();
    expect(sheet.getByText(target.username)).toBeVisible();
    expect(sheet.getByText("启用")).toBeVisible();
    expect(sheet.getByText("创建时间").nextElementSibling?.querySelector("time")).toHaveAttribute(
      "datetime",
      target.createdAt
    );
    expect(sheet.getByText("更新时间").nextElementSibling?.querySelector("time")).toHaveAttribute(
      "datetime",
      updatedAt
    );
    expect(sheet.queryByText(/密码|凭据|会话|password|token/i)).not.toBeInTheDocument();
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    await waitFor(() => expect(trigger).toHaveFocus());
  });

  it.each(["列表", "详情"])(
    "%s请求遇到 401 立即隐藏旧数据，替换到可恢复筛选的登录地址",
    async (source) => {
      const sessionCheck = deferred<void>();
      const expired = () => {
        server.use(
          http.get("*/api/auth/me", async () => {
            await sessionCheck.promise;
            return anonymous();
          })
        );
        return anonymous();
      };
      server.use(http.get(source === "列表" ? "*/api/users" : `*/api/users/${target.id}`, expired));
      const entry = "/auth/users?q=qa_&enabled=false";
      const history = openUsers(entry);
      if (source === "详情") {
        await userEvent.click(await screen.findByRole("button", { name: target.username }));
      }
      try {
        await waitFor(() => expect(history.location.pathname).toBe("/login"));
        expect(screen.queryByText(target.username)).not.toBeInTheDocument();
        expect(screen.queryByText(admin.username)).not.toBeInTheDocument();
        expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      } finally {
        sessionCheck.resolve();
      }
      expect(await screen.findByRole("button", { name: "登录" })).toBeVisible();
      expect(new URLSearchParams(history.location.search).get("redirect")).toBe(entry);
      expect(history.length).toBe(1);
    }
  );

  it("操作列打开已删除目标的详情显示 404 提示并重新加载列表", async () => {
    const user = userEvent.setup();
    openUsers();
    const action = await screen.findByRole("button", { name: `查看 ${target.username} 的详情` });
    server.use(
      http.get(`*/api/users/${target.id}`, () => new HttpResponse(null, { status: 404 })),
      http.get("*/api/users", () => HttpResponse.json({ ...result, items: [], total: 0 }))
    );
    await user.click(action);
    expect(await screen.findByRole("alert")).toHaveTextContent("该用户已不存在");
    expect(await screen.findByText("没有匹配的用户")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "关闭" }));
    expect(screen.queryByText(target.username)).not.toBeInTheDocument();
    expect(screen.getByText("没有匹配的用户")).toBeVisible();
    await waitFor(() => expect(screen.getByRole("searchbox", { name: "用户名" })).toHaveFocus());
  });

  it("直达越界页时替换成有效末页，保留筛选且不添加历史", async () => {
    server.use(
      http.get("*/api/users", ({ request }) => {
        const page = Number(new URL(request.url).searchParams.get("page"));
        return HttpResponse.json({ ...result, items: page === 2 ? [target] : [], page, total: 21 });
      })
    );
    const history = openUsers("/auth/users?q=qa_&page=99");
    expect(await screen.findByRole("button", { name: target.username })).toBeVisible();
    expect(history.location.href).toBe("/auth/users?q=qa_&page=2");
    expect(history.length).toBe(1);
    expect(screen.getByText("2 / 2")).toBeVisible();
  });

  it("切换筛选取消挂起的列表查询，迟到的响应不能覆盖当前结果", async () => {
    const pending = deferred<void>();
    const started = deferred<AbortSignal>();
    server.use(
      http.get("*/api/users", async ({ request }) => {
        if (new URL(request.url).searchParams.has("enabled")) return HttpResponse.json(result);
        started.resolve(request.signal);
        await pending.promise;
        return HttpResponse.json({ ...result, items: [{ ...target, username: "stale_user" }] });
      })
    );
    openUsers();
    const signal = await started.promise;
    try {
      await userEvent.selectOptions(screen.getByRole("combobox", { name: "状态" }), "false");
      expect(await screen.findByRole("button", { name: target.username })).toBeVisible();
      expect(signal.aborted).toBe(true);
    } finally {
      await act(async () => pending.resolve());
    }
    expect(screen.queryByText("stale_user")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: target.username })).toBeVisible();
  });

  it("关闭详情后取消等待，迟到的 401 不影响新打开的用户", async () => {
    const user = userEvent.setup();
    const second = { ...target, id: "second-user", username: "qa_003", displayName: "另一个用户" };
    const pending = deferred<void>();
    const started = deferred<AbortSignal>();
    server.use(
      http.get("*/api/users", () =>
        HttpResponse.json({ ...result, items: [target, second], total: 2 })
      ),
      http.get(`*/api/users/${target.id}`, async ({ request }) => {
        started.resolve(request.signal);
        await pending.promise;
        return anonymous();
      }),
      http.get(`*/api/users/${second.id}`, () => HttpResponse.json(second))
    );
    const history = openUsers();
    await user.click(await screen.findByRole("button", { name: target.username }));
    const signal = await started.promise;
    try {
      await user.click(await screen.findByRole("button", { name: "关闭" }));
      expect(signal.aborted).toBe(true);
      await user.click(screen.getByRole("button", { name: second.username }));
      expect(await within(screen.getByRole("dialog")).findByText(second.username)).toBeVisible();
    } finally {
      await act(async () => pending.resolve());
    }
    expect(history.location.href).toBe("/auth/users");
    expect(within(screen.getByRole("dialog")).getByText(second.username)).toBeVisible();
  });

  it("末页唯一用户被删除时保留提示，关闭后自动恢复有效页", async () => {
    const user = userEvent.setup();
    server.use(http.get("*/api/users", () => HttpResponse.json({ ...result, page: 2, total: 21 })));
    const history = openUsers("/auth/users?q=qa_&page=2");
    const action = await screen.findByRole("button", { name: target.username });
    const previous = { ...target, id: "first-user", username: "qa_001" };
    server.use(
      http.get(`*/api/users/${target.id}`, () => new HttpResponse(null, { status: 404 })),
      http.get("*/api/users", ({ request }) => {
        const page = Number(new URL(request.url).searchParams.get("page") ?? 1);
        return HttpResponse.json({
          ...result,
          items: page === 1 ? [previous] : [],
          page,
          total: 1
        });
      })
    );
    await user.click(action);
    expect(await screen.findByRole("alert")).toHaveTextContent("该用户已不存在");
    await user.click(screen.getByRole("button", { name: "关闭" }));
    expect(await screen.findByRole("button", { name: previous.username })).toBeVisible();
    expect(history.location.href).toBe("/auth/users?q=qa_");
    expect(history.length).toBe(1);
  });

  it("详情服务异常可在原侧板中重试", async () => {
    const user = userEvent.setup();
    server.use(http.get(`*/api/users/${target.id}`, () => HttpResponse.error()));
    openUsers();
    await user.click(await screen.findByRole("button", { name: target.username }));
    const sheet = within(screen.getByRole("dialog"));
    expect(await sheet.findByRole("alert")).toHaveTextContent("用户详情加载失败");
    server.use(http.get(`*/api/users/${target.id}`, () => HttpResponse.json(target)));
    await user.click(sheet.getByRole("button", { name: "重试" }));
    expect(await sheet.findByText(target.username)).toBeVisible();
    expect(sheet.queryByRole("alert")).not.toBeInTheDocument();
  });

  it.each(["00123", "true", "false", "null", "1e3", "12345678901234567890"])(
    "保留查询文本 %s 的原样拼写",
    async (q) => {
      const requestQuery = deferred<string | null>();
      server.use(
        http.get("*/api/users", ({ request }) => {
          requestQuery.resolve(new URL(request.url).searchParams.get("q"));
          return HttpResponse.json(result);
        })
      );
      const history = openUsers(`/auth/users?q=${q}`);
      expect(await screen.findByRole("searchbox", { name: "用户名" })).toHaveValue(q);
      expect(await requestQuery.promise).toBe(q);
      expect(history.location.href).toBe(`/auth/users?q=${q}`);
    }
  );

  it("不把非法查询传到接口，仍保留有效字段", async () => {
    const requestQuery = deferred<string>();
    server.use(
      http.get("*/api/users", ({ request }) => {
        requestQuery.resolve(new URL(request.url).search);
        return HttpResponse.json(result);
      })
    );
    const history = openUsers(
      "/auth/users?q=x%25&enabled=false&page=0&pageSize=101&password=ignored"
    );
    await screen.findByRole("table");
    expect(history.location.href).toBe("/auth/users?enabled=false");
    expect(await requestQuery.promise).toBe("?enabled=false");
  });
});
