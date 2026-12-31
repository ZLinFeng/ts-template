import { WRITE_HEADERS } from "@best-ts/shared";
import fastifyCookie from "@fastify/cookie";
import type { FastifyInstance } from "fastify";
import type { SecurityConfig } from "../../config/index.ts";

export function registerSessionSecurity(server: FastifyInstance, { webOrigin }: SecurityConfig) {
  server.register(fastifyCookie);
  server.addHook("onRequest", async (request, reply) => {
    // 只处理已注册的 API 路由，保留 Fastify 对未命中路由的原始响应。
    if (!request.routeOptions.url?.startsWith("/api/")) return;
    reply.header("Cache-Control", "no-store");
    if (["GET", "HEAD", "OPTIONS"].includes(request.method)) return;

    const headers = request.headers;
    if (
      !webOrigin ||
      headers.origin !== webOrigin ||
      headers["x-requested-with"] !== WRITE_HEADERS["X-Requested-With"]
    ) {
      return reply.status(403).send({ code: "FORBIDDEN", message: "请求来源无效" });
    }
    const hasBody = headers["transfer-encoding"] || Number(headers["content-length"]) > 0;
    if (
      hasBody &&
      headers["content-type"]?.split(";")[0].trim().toLowerCase() !== "application/json"
    ) {
      return reply.status(415).send({ code: "INVALID_INPUT", message: "请求体必须为 JSON" });
    }
  });
}

export function sessionCookie({ webOrigin }: SecurityConfig) {
  // 只有配置校验过的本机开发和测试来源能使用 HTTP。
  const secure = !webOrigin.startsWith("http://");
  return {
    name: secure ? "__Host-session" : "session",
    options: { path: "/", httpOnly: true, sameSite: "lax", secure } as const
  };
}
