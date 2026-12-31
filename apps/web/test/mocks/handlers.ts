import type { PublicUser } from "@best-ts/shared";
import { HttpResponse, http } from "msw";

export const admin = {
  id: "current-user",
  username: "demo_user",
  displayName: null,
  enabled: true,
  version: 1,
  createdAt: "2026-01-01T00:00:00Z",
  updatedAt: "2026-01-01T00:00:00Z"
} satisfies PublicUser;

export function anonymous() {
  return HttpResponse.json({ code: "UNAUTHENTICATED", message: "请重新登录" }, { status: 401 });
}

export const handlers = [
  http.get("*/api/health", () => HttpResponse.json({ status: "ok" })),
  http.get("*/api/auth/me", anonymous)
];
