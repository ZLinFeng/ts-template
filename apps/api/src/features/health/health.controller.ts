import { HEALTH_PATH, HealthResponseSchema, type HealthResponse } from "@best-ts/shared";
import { Controller, Get } from "@nestjs/common";
import { RouteSchema } from "@nestjs/platform-fastify";

@Controller(HEALTH_PATH)
export class HealthController {
  @Get()
  @RouteSchema({ response: { 200: HealthResponseSchema } })
  health(): HealthResponse {
    return { status: "ok" };
  }
}
