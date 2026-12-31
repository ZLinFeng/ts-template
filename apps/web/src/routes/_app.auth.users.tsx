import { createFileRoute } from "@tanstack/react-router";
import { PROJECT_NAME } from "@/app/brand";
import { validateUserSearch } from "@/features/users/search";
import { UsersPage } from "@/features/users/users-page";

export const Route = createFileRoute("/_app/auth/users")({
  validateSearch: validateUserSearch,
  remountDeps: ({ search }) => search,
  head: () => ({ meta: [{ title: `Users · ${PROJECT_NAME}` }] }),
  component: Users
});

function Users() {
  const query = Route.useSearch();
  const navigate = Route.useNavigate();
  return (
    <UsersPage query={query} onSearch={(search, replace) => void navigate({ search, replace })} />
  );
}
