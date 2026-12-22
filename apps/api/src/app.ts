import { NestFactory } from "@nestjs/core";
import { FastifyAdapter, type NestFastifyApplication } from "@nestjs/platform-fastify";
import type { FastifyError } from "fastify";
import { APP_CONFIG, type AppConfig } from "./config/index.ts";
import { HealthController } from "./features/health/health.controller.ts";
import { TasksController } from "./features/tasks/tasks.controller.ts";
import { openTaskStore, TASK_STORE } from "./features/tasks/store.ts";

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
        throw error;
      }
      return handler.call(this, error, request, reply);
    });
  }
}

export function buildApp({ config }: AppOptions) {
  const adapter = new ApiAdapter({
    logger: config.logger.enabled ? { level: config.logger.level } : false,
    ajv: { customOptions: { coerceTypes: false, removeAdditional: false } }
  });

  return NestFactory.create<NestFastifyApplication>(
    {
      controllers: [HealthController, TasksController],
      providers: [
        { provide: APP_CONFIG, useValue: config },
        {
          provide: TASK_STORE,
          inject: [APP_CONFIG],
          useFactory: ({ database }: AppConfig) => {
            const store = openTaskStore(database.path);
            return { ...store, onApplicationShutdown: store.close };
          }
        }
      ]
    },
    adapter,
    { logger: false, abortOnError: false, bodyParser: false }
  );
}
