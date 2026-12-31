import { createMemoryHistory, RouterProvider } from "@tanstack/react-router";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HttpResponse, http } from "msw";
import { describe, expect, it } from "vitest";
import { PROJECT_NAME } from "@/app/brand";
import { createAppRouter } from "@/app/router";
import { admin, anonymous } from "../../../mocks/handlers";
import { server } from "../../../mocks/server";

async function openLogin() {
  const user = userEvent.setup();
  const history = createMemoryHistory({ initialEntries: ["/login"] });
  render(<RouterProvider router={createAppRouter(history)} />);
  const submit = await screen.findByRole("button", { name: "登录" });
  const username = screen.getByRole("textbox", { name: "用户名" });
  const password = screen.getByLabelText("密码");
  return { user, history, username, password, submit };
}

async function fillLogin() {
  const controls = await openLogin();
  const { user, username, password } = controls;
  await user.type(username, admin.username);
  await user.click(password);
  await user.paste(crypto.randomUUID());
  return controls;
}

describe("登录", () => {
  it("品牌和表单独立展示，只能依次聚焦用户名、掩码密码和登录", async () => {
    const { user, username, password, submit } = await openLogin();
    expect(screen.getByRole("main")).toHaveTextContent(PROJECT_NAME);
    expect(screen.getByRole("heading", { name: "登录", level: 1 })).toBeVisible();
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
    expect(screen.getAllByRole("button")).toHaveLength(1);
    expect(username).toHaveAttribute("type", "text");
    expect(username).toHaveAttribute("autocomplete", "username");
    expect(password).toHaveAttribute("type", "password");
    expect(password).toHaveAttribute("autocomplete", "current-password");
    for (const control of [username, password, submit]) {
      await user.tab();
      expect(control).toHaveFocus();
    }
  });

  it("空白用户名与空密码分别提示必填，聚焦首个错误且不发送请求", async () => {
    let requests = 0;
    server.use(
      http.post("*/api/auth/login", () => {
        requests++;
        return HttpResponse.error();
      })
    );
    const { user, username, password, submit } = await openLogin();
    await user.type(username, "   ");
    await user.click(submit);

    expect(username).toBeInvalid();
    expect(username).toHaveAccessibleDescription("请输入用户名");
    expect(password).toHaveAccessibleDescription("请输入密码");
    expect(username).toHaveFocus();
    await user.type(username, "demo_user");
    expect(username).toBeValid();
    await user.click(submit);
    expect(password).toHaveFocus();
    expect(requests).toBe(0);
  });

  it("按 Unicode 码点检查登录长度，不静默截断输入", async () => {
    let requests = 0;
    server.use(
      http.post("*/api/auth/login", () => {
        requests++;
        return HttpResponse.error();
      })
    );
    const { user, username, password, submit } = await openLogin();
    await user.click(username);
    await user.paste("a".repeat(129));
    await user.click(password);
    await user.paste("🍋".repeat(129));
    await user.click(submit);
    expect(username).toHaveAccessibleDescription("用户名最多 128 个字符");
    expect(password).toHaveAccessibleDescription("密码最多 128 个字符");
    expect(requests).toBe(0);
  });

  it("非邮箱用户名按回车同源登录，密码首尾空格原样保留，按会话显示当前账号", async () => {
    const secret = ` ${crypto.randomUUID()}${"🍋".repeat(90)} `;
    let authenticated = false;
    server.use(
      http.post(`${window.location.origin}/api/auth/login`, async ({ request }) => {
        const input = (await request.json()) as Record<string, unknown>;
        authenticated = input.username === admin.username && input.password === secret;
        return authenticated ? HttpResponse.json(admin) : anonymous();
      }),
      http.get("*/api/auth/me", () => (authenticated ? HttpResponse.json(admin) : anonymous()))
    );
    const { user, history, username, password } = await openLogin();
    await user.type(username, `  ${admin.username}  `);
    await user.click(password);
    await user.paste(secret);
    await user.keyboard("{Enter}");

    expect(await screen.findByText(admin.username)).toBeVisible();
    expect(history.location.href).toBe("/");
    expect(localStorage.length).toBe(0);
    expect(sessionStorage.length).toBe(0);
  });

  it("点击登录后锁定表单，重复按回车或点击都只发送一次请求", async () => {
    let requests = 0;
    let finish!: () => void;
    const pending = new Promise<void>((resolve) => {
      finish = resolve;
    });
    server.use(
      http.post("*/api/auth/login", async () => {
        requests++;
        await pending;
        return HttpResponse.json(admin);
      }),
      http.get("*/api/auth/me", () => (requests ? HttpResponse.json(admin) : anonymous()))
    );
    const { user, password, submit } = await fillLogin();
    await user.click(submit);
    try {
      expect(submit).toBeDisabled();
      expect(password).toBeDisabled();
      await user.keyboard("{Enter}");
      await user.click(submit);
    } finally {
      finish();
    }
    expect(await screen.findByText(admin.username)).toBeVisible();
    expect(requests).toBe(1);
  });

  it("401 只提示用户名或密码错误，保留用户名并允许重试", async () => {
    server.use(
      http.post("*/api/auth/login", () =>
        HttpResponse.json(
          { code: "INVALID_CREDENTIALS", message: "不展示服务端细节" },
          { status: 401 }
        )
      )
    );
    const { user, username, submit, history } = await fillLogin();
    await user.click(submit);
    expect(await screen.findByRole("alert")).toHaveTextContent(/^用户名或密码错误$/);
    expect(history.location.pathname).toBe("/login");
    expect(username).toHaveValue(admin.username);
    expect(submit).toBeEnabled();

    server.use(
      http.post("*/api/auth/login", () => HttpResponse.json(admin)),
      http.get("*/api/auth/me", () => HttpResponse.json(admin))
    );
    await user.click(submit);
    expect(await screen.findByText(admin.username)).toBeVisible();
  });

  it("429 按 Retry-After 提示等待时间", async () => {
    server.use(
      http.post("*/api/auth/login", () =>
        HttpResponse.json(
          { code: "RATE_LIMITED", message: "尝试次数过多，请稍后重试" },
          { status: 429, headers: { "Retry-After": "37" } }
        )
      )
    );
    const { user, submit, history } = await fillLogin();
    await user.click(submit);
    expect(await screen.findByRole("alert")).toHaveTextContent("尝试次数过多，请在 37 秒后重试");
    expect(history.location.pathname).toBe("/login");
  });

  it.each([
    ["断网", HttpResponse.error(), "登录服务暂时不可用，请稍后重试"],
    ["服务故障", new HttpResponse(null, { status: 503 }), "登录服务暂时不可用，请稍后重试"],
    ["拒绝访问", new HttpResponse(null, { status: 403 }), "登录请求受限"]
  ] as const)("%s 时停留在登录页并可以重试", async (_scenario, response, message) => {
    server.use(http.post("*/api/auth/login", () => response));
    const { user, history, submit } = await fillLogin();
    await user.click(submit);
    expect(await screen.findByRole("alert")).toHaveTextContent(message);
    expect(history.location.pathname).toBe("/login");
    expect(submit).toBeEnabled();
  });
});
