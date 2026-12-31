import { readFileSync } from "node:fs";
import { expect, type Page } from "@playwright/test";

const brand = readFileSync(
  new URL("../../apps/web/src/app/project-name.txt", import.meta.url),
  "utf8"
).trim();

export function teamSwitcher(page: Page) {
  return page.locator('[data-slot="sidebar-header"]').getByRole("button");
}

export function homeLink(page: Page) {
  return page
    .getByRole("navigation", { name: "主导航" })
    .getByRole("link", { name: brand, exact: true });
}

export async function checkPage(page: Page, title: "登录" | "首页" | "Users" | "页面不存在") {
  await expect(page).toHaveTitle(`${title} · ${brand}`);
  const main = page.getByRole("main");
  await expect(main).toHaveCount(1);
  await expect(main.getByRole("heading", { level: 1, name: title })).toBeVisible();
  if (title === "登录") {
    await expect(main.getByText(brand, { exact: true })).toBeVisible();
    await expect(page.getByRole("navigation")).toHaveCount(0);
  }
}
