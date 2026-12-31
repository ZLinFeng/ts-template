import { createRootRoute, HeadContent, Outlet } from "@tanstack/react-router";
import { NotFoundPage } from "@/app/not-found-page";

export const Route = createRootRoute({
  notFoundComponent: NotFoundPage,
  component: () => (
    <>
      <HeadContent />
      <Outlet />
    </>
  )
});
