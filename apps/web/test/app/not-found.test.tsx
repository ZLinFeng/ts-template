import { createMemoryHistory, RouterProvider } from "@tanstack/react-router";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { describe, expect, it } from "vitest";
import { PROJECT_NAME } from "@/app/brand";
import { createAppRouter } from "@/app/router";
import { admin } from "../mocks/handlers";
import { server } from "../mocks/server";

function openPage(entry: string) {
  const history = createMemoryHistory({ initialEntries: [entry] });
  const router = createAppRouter(history);
  const { unmount } = render(<RouterProvider router={router} />);
  return { history, router, unmount };
}

describe("未找到页面", () => {
  it.each([
    "/tasks",
    "/tasks/123",
    "/missing/page",
    "/auth",
    "/auth/users/unknown",
    "/auth/users/未知后缀",
    "/login/unknown",
    "/missing/page?q=abc#section",
    "/missing/page?tag=one&tag=two#section",
    "/tasks?tag=&tag=00123&tag=true&page=2#section"
  ])("直达及刷新 %s 保留地址和中文标题，不请求任务、会话或用户数据", async (entry) => {
    const requests: string[] = [];
    server.use(
      http.all("*/api/*", ({ request }) => {
        requests.push(request.url);
        return new HttpResponse(null, { status: 404 });
      })
    );

    let address = entry;
    for (let load = 0; load < 2; load++) {
      const { history, router, unmount } = openPage(address);
      expect(await screen.findByRole("heading", { name: "页面不存在", level: 1 })).toBeVisible();
      expect(screen.getByRole("main")).toBeVisible();
      expect(document.title).toBe(`页面不存在 · ${PROJECT_NAME}`);
      expect(document.head.querySelectorAll("title")).toHaveLength(1);
      expect(history.location.href).toBe(entry);
      expect(router.state.location.searchStr).toBe(history.location.search);
      address = history.location.href;
      unmount();
    }
    expect(requests).toHaveLength(0);
  });

  it("已登录时可用键盘返回首页", async () => {
    server.use(http.get("*/api/auth/me", () => HttpResponse.json(admin)));
    const user = userEvent.setup();
    const { history } = openPage("/tasks/123?legacy=true#card");
    const link = await screen.findByRole("link", { name: "返回首页" });
    expect(history.location.href).toBe("/tasks/123?legacy=true#card");
    expect(screen.queryByRole("navigation")).not.toBeInTheDocument();
    expect(link).toHaveAttribute("href", "/");
    await user.tab();
    expect(link).toHaveFocus();
    await user.keyboard("{Enter}");

    expect(await screen.findByRole("heading", { name: "首页" })).toBeVisible();
    expect(history.location.href).toBe("/");
    expect(document.title).toBe(`首页 · ${PROJECT_NAME}`);
  });

  it("未登录时点击返回首页，经首页守卫进入登录页", async () => {
    const { history } = openPage("/auth/users/unknown");
    await userEvent.click(await screen.findByRole("link", { name: "返回首页" }));

    expect(await screen.findByRole("button", { name: "登录" })).toBeVisible();
    expect(history.location.pathname).toBe("/login");
    expect(new URLSearchParams(history.location.search).get("redirect")).toBe("/");
    expect(document.title).toBe(`登录 · ${PROJECT_NAME}`);
  });
});
