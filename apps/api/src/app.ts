import { APP_GUARD, NestFactory } from "@nestjs/core";
import { FastifyAdapter, type NestFastifyApplication } from "@nestjs/platform-fastify";
import type { FastifyError, FastifyRequest } from "fastify";
import { APP_CONFIG, type AppConfig } from "./config/index.ts";
import { DATABASE, openDatabase } from "./database.ts";
import { AuthController } from "./features/auth/auth.controller.ts";
import { registerSessionSecurity } from "./features/auth/http.ts";
import { SessionGuard } from "./features/auth/session.guard.ts";
import { Sessions } from "./features/auth/sessions.ts";
import { HealthController } from "./features/health/health.controller.ts";
import { UsersController } from "./features/users/users.controller.ts";

interface AppOptions {
  config: AppConfig;
}

class ApiAdapter extends FastifyAdapter {
  // 保留 Fastify 原生的路由未命中响应，控制器内的 404 仍由 Nest 处理。
  override setNotFoundHandler() {
    return this.getInstance();
  }

  override setErrorHandler(handler: Parameters<FastifyAdapter["setErrorHandler"]>[0]) {
    return this.getInstance().setErrorHandler<FastifyError>(function (error, request, reply) {
      // 重新抛出时，Fastify 会交给上层默认处理器，保留原始错误码和文案。
      if (
        (error?.statusCode === 400 || error?.statusCode === 415) &&
        typeof error.code === "string" &&
        error.code.startsWith("FST_ERR_")
      ) {
        if (request.routeOptions.url?.startsWith("/api/")) {
          return reply
            .status(error.statusCode)
            .send({ code: "INVALID_INPUT", message: "请求参数无效" });
        }
        throw error;
      }
      return handler.call(this, error, request, reply);
    });
  }
}

export function buildApp({ config }: AppOptions) {
  const adapter = new ApiAdapter({
    trustProxy: config.security.trustedProxies.length ? config.security.trustedProxies : false,
    logger: config.logger.enabled
      ? {
          level: config.logger.level,
          // 只记录路由模板，避免将原始查询串、Cookie 或请求体写入日志。
          serializers: {
            req: (request: FastifyRequest) => ({
              method: request.method,
              url: request.routeOptions?.url
            })
          }
        }
      : false,
    ajv: { customOptions: { coerceTypes: false, removeAdditional: false } }
  });

  registerSessionSecurity(adapter.getInstance(), config.security);

  return NestFactory.create<NestFastifyApplication>(
    {
      controllers: [HealthController, AuthController, UsersController],
      providers: [
        Sessions,
        { provide: APP_GUARD, useClass: SessionGuard },
        { provide: APP_CONFIG, useValue: config },
        {
          provide: DATABASE,
          inject: [APP_CONFIG],
          useFactory: ({ database }: AppConfig) => {
            const db = openDatabase(database.path);
            return Object.assign(db, { onApplicationShutdown: () => db.close() });
          }
        }
      ]
    },
    adapter,
    { logger: false, abortOnError: false, bodyParser: false }
  );
}
