import { createMemoryHistory, RouterProvider } from "@tanstack/react-router";
import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HttpResponse, http } from "msw";
import { describe, expect, it } from "vitest";
import { createAppRouter } from "@/app/router";
import { admin, anonymous } from "../../../mocks/handlers";
import { server } from "../../../mocks/server";

async function openHome() {
  const user = userEvent.setup();
  const history = createMemoryHistory({ initialEntries: ["/", "/"] });
  render(<RouterProvider router={createAppRouter(history)} />);
  expect(await screen.findByText(admin.username)).toBeVisible();
  return { user, history, account: screen.getByRole("button", { name: "账户菜单" }) };
}

describe("首页", () => {
  it("用键盘从账户菜单退出后清除身份，后退也无法恢复旧数据", async () => {
    let authenticated = true;
    server.use(
      http.get("*/api/auth/me", () => (authenticated ? HttpResponse.json(admin) : anonymous())),
      http.post(`${window.location.origin}/api/auth/logout`, () => {
        authenticated = false;
        return new HttpResponse(null, { status: 204 });
      })
    );
    const { user, history, account } = await openHome();
    expect(screen.getByRole("heading", { level: 1, name: "首页" })).toBeVisible();
    expect(screen.getByRole("main")).toHaveTextContent("管理员");
    account.focus();
    await user.keyboard("{Enter}");
    const logout = await screen.findByRole("menuitem", { name: "Log out" });
    await user.keyboard("{End}");
    await waitFor(() => expect(logout).toHaveFocus());
    await user.keyboard("{Enter}");
    expect(await screen.findByRole("button", { name: "登录" })).toBeVisible();
    expect(screen.queryByText(admin.username)).not.toBeInTheDocument();
    expect(history.location.href).toBe("/login");
    expect(history.length).toBe(2);

    await act(() => history.back());
    await waitFor(() =>
      expect(new URLSearchParams(history.location.search).get("redirect")).toBe("/")
    );
    expect(history.location.pathname).toBe("/login");
    expect(screen.queryByText(admin.username)).not.toBeInTheDocument();
    expect(screen.getByLabelText("用户名")).toHaveValue("");
    expect(screen.getByLabelText("密码")).toHaveValue("");
  });

  it("等待注销期间禁止重复提交，失败后保留身份并允许重试", async () => {
    let finish!: () => void;
    const pending = new Promise<void>((resolve) => {
      finish = resolve;
    });
    server.use(
      http.get("*/api/auth/me", () => HttpResponse.json(admin)),
      http.post("*/api/auth/logout", async () => {
        await pending;
        return HttpResponse.error();
      })
    );
    const { user, history, account } = await openHome();
    await user.click(account);
    await user.click(await screen.findByRole("menuitem", { name: "Log out" }));
    try {
      expect(account).toBeDisabled();
      expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    } finally {
      finish();
    }
    expect(await screen.findByRole("alert")).toHaveTextContent("退出登录失败，请重试");
    expect(history.location.pathname).toBe("/");
    expect(screen.getByText(admin.username)).toBeVisible();
    expect(account).toBeEnabled();
    await user.click(account);
    expect(await screen.findByRole("menuitem", { name: "Log out" })).toBeVisible();
  });
});
