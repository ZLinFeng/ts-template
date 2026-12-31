import { render, screen, within } from "@testing-library/react";
import { expect, it } from "vitest";
import { MainLayout } from "@/app/layout/main-layout";

it("renders page content inside the main landmark", () => {
  render(
    <MainLayout>
      <h1>工作台</h1>
    </MainLayout>
  );

  const main = within(screen.getByRole("main"));
  expect(main.getByRole("heading", { name: "工作台" })).toBeInTheDocument();
});
