import { createMemoryHistory, RouterProvider } from "@tanstack/react-router";
import { render, screen } from "@testing-library/react";
import { expect, it } from "vitest";
import { createAppRouter } from "@/app/router";

it.each([
  ["/login?redirect=%2F&redirect=%2Fauth%2Fusers", null],
  [
    "/auth/users?q=one&q=two&enabled=true&enabled=false&page=2&page=3&pageSize=10&other=1",
    "/auth/users?pageSize=10"
  ],
  ["/auth/users?q=00123&pageSize=10&pageSize=20", "/auth/users?q=00123"]
])("匿名打开 %s 时登录页丢弃重复字段，只保留合法回跳参数", async (entry, target) => {
  const history = createMemoryHistory({ initialEntries: [entry] });
  render(<RouterProvider router={createAppRouter(history)} />);
  expect(await screen.findByRole("button", { name: "登录" })).toBeVisible();
  expect(history.location.pathname).toBe("/login");
  expect(new URLSearchParams(history.location.search).get("redirect")).toBe(target);
});
