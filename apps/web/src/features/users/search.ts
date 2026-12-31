import { USER_SEARCH_PATTERN, type UserListQuery } from "@best-ts/shared";

function positiveInteger(value: unknown) {
  const number = typeof value === "string" && /^[1-9]\d*$/.test(value) ? Number(value) : value;
  return typeof number === "number" && Number.isSafeInteger(number) && number > 0
    ? number
    : undefined;
}

export function validateUserSearch(search: Record<string, unknown>): UserListQuery {
  const result: UserListQuery = {};
  const { q, enabled } = search;
  if (typeof q === "string" || typeof q === "number" || typeof q === "boolean") {
    const username = String(q).trim();
    if (username && USER_SEARCH_PATTERN.test(username)) result.q = username;
  }
  if (enabled === true || enabled === "true") result.enabled = true;
  if (enabled === false || enabled === "false") result.enabled = false;
  const page = positiveInteger(search.page);
  const pageSize = positiveInteger(search.pageSize);
  if (page) result.page = page;
  if (pageSize && pageSize <= 100) result.pageSize = pageSize;
  return result;
}
