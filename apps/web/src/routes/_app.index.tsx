import { createFileRoute } from "@tanstack/react-router";
import { PROJECT_NAME } from "@/app/brand";
import { HomePage } from "@/features/auth/views/home-page";

export const Route = createFileRoute("/_app/")({
  head: () => ({ meta: [{ title: `首页 · ${PROJECT_NAME}` }] }),
  component: Home
});

function Home() {
  const { user } = Route.useRouteContext();
  return <HomePage user={user} />;
}
