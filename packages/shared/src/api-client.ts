import type { Static, TSchema } from "@sinclair/typebox";
import { Check } from "@sinclair/typebox/value";
import {
  ErrorResponseSchema,
  LOGIN_PATH,
  LOGOUT_PATH,
  ME_PATH,
  PublicUserSchema,
  WRITE_HEADERS,
  type LoginInput
} from "./auth.ts";
import { HEALTH_PATH, HealthResponseSchema } from "./health.ts";
import { USERS_PATH, UserListSchema, type UserListQuery } from "./users.ts";

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly retryAfter?: number;

  constructor(status: number, code: string, message: string, retryAfter?: number) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.retryAfter = retryAfter;
  }
}

export function createApiClient(baseUrl?: string) {
  const origin = baseUrl === undefined ? "" : new URL(baseUrl).origin;

  // 共享包也会在没有 DOM 类型的 Node 环境通过源码引入。
  const browser = globalThis as { location?: { origin: string } };
  const sessionOptions = {
    mode: "same-origin",
    credentials: "same-origin",
    redirect: "error"
  } as const;

  async function request(path: string, options?: RequestInit) {
    if (options?.mode === "same-origin" && origin && origin !== browser.location?.origin) {
      throw new Error("Authentication requires a same-origin API");
    }
    const timeout = AbortSignal.timeout(5_000);
    const signal = options?.signal ? AbortSignal.any([options.signal, timeout]) : timeout;
    const response = await fetch(`${origin}${path}`, { ...options, cache: "no-store", signal });

    if (!response.ok) {
      const body: unknown = await response.json().catch(() => undefined);
      const retryAfter = Number(response.headers.get("Retry-After"));
      const error = Check(ErrorResponseSchema, body)
        ? body
        : { code: "HTTP_ERROR", message: `HTTP ${response.status}` };
      throw new ApiError(
        response.status,
        error.code,
        error.message,
        Number.isSafeInteger(retryAfter) && retryAfter > 0 ? retryAfter : undefined
      );
    }

    return response;
  }

  async function readJson<S extends TSchema>(
    schema: S,
    path: string,
    options?: RequestInit
  ): Promise<Static<S>> {
    const response = await request(path, options);
    const body: unknown = await response.json();
    if (!Check(schema, body)) {
      throw new Error("Unexpected response from API");
    }
    return body;
  }

  return {
    health: () => readJson(HealthResponseSchema, HEALTH_PATH),
    login: ({ username, password }: LoginInput, signal?: AbortSignal) =>
      readJson(PublicUserSchema, LOGIN_PATH, {
        ...sessionOptions,
        signal,
        method: "POST",
        headers: { ...WRITE_HEADERS, "Content-Type": "application/json" },
        body: JSON.stringify({ username, password })
      }),
    me: (signal?: AbortSignal) =>
      readJson(PublicUserSchema, ME_PATH, { ...sessionOptions, signal }),
    async logout(signal?: AbortSignal) {
      const response = await request(LOGOUT_PATH, {
        ...sessionOptions,
        signal,
        method: "POST",
        headers: WRITE_HEADERS
      });
      if (response.status !== 204) throw new Error(`Unexpected response from ${LOGOUT_PATH}`);
    },
    listUsers(query: UserListQuery = {}, signal?: AbortSignal) {
      const params = new URLSearchParams();
      const q = query.q?.trim();
      if (q) params.set("q", q);
      if (query.enabled !== undefined) params.set("enabled", String(query.enabled));
      if (query.page !== undefined) params.set("page", String(query.page));
      if (query.pageSize !== undefined) params.set("pageSize", String(query.pageSize));
      const path = params.size ? `${USERS_PATH}?${params}` : USERS_PATH;
      return readJson(UserListSchema, path, { ...sessionOptions, signal });
    },
    async getUser(id: string, signal?: AbortSignal) {
      if (!id || id === "." || id === "..") throw new Error("Invalid user ID");
      return readJson(PublicUserSchema, `${USERS_PATH}/${encodeURIComponent(id)}`, {
        ...sessionOptions,
        signal
      });
    }
  };
}
