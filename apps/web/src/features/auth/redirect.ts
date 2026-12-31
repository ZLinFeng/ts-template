import { parseSearch, stringifySearch } from "@/app/search";
import { validateUserSearch } from "@/features/users/search";

export function usersTarget(href: unknown) {
  if (typeof href !== "string" || href.includes("#")) return;
  const index = href.indexOf("?");
  const path = index < 0 ? href : href.slice(0, index);
  if (path !== "/auth/users") return;

  return validateUserSearch(parseSearch(index < 0 ? "" : href.slice(index)));
}

export function validateLoginSearch(search: Record<string, unknown>): { redirect?: string } {
  if (search.redirect === "/") return { redirect: "/" };
  const query = usersTarget(search.redirect);
  return query ? { redirect: `/auth/users${stringifySearch(query)}` } : {};
}

export function loginOptions(href: string) {
  return { to: "/login", search: validateLoginSearch({ redirect: href }), replace: true } as const;
}
