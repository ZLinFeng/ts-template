import {
  LOGIN_PATH,
  LOGOUT_PATH,
  ME_PATH,
  LoginSchema,
  PublicUserSchema,
  type LoginInput
} from "@best-ts/shared";
import {
  BadRequestException,
  Body,
  Controller,
  Get,
  HttpCode,
  HttpException,
  Inject,
  Post,
  Req,
  Res,
  UnauthorizedException
} from "@nestjs/common";
import { RouteSchema } from "@nestjs/platform-fastify";
import type { FastifyReply, FastifyRequest } from "fastify";
import { APP_CONFIG, type AppConfig } from "../../config/index.ts";
import { usernameKey } from "./credentials.ts";
import { LoginLimit } from "./login-limit.ts";
import { sessionCookie } from "./http.ts";
import type { SessionRequest } from "./session.guard.ts";
import { Sessions } from "./sessions.ts";

@Controller()
export class AuthController {
  private readonly cookie;
  private readonly limits = new LoginLimit();

  constructor(
    @Inject(Sessions) private readonly sessions: Sessions,
    @Inject(APP_CONFIG) config: AppConfig
  ) {
    this.cookie = sessionCookie(config.security);
  }

  @Post(LOGIN_PATH)
  @HttpCode(200)
  @RouteSchema({ body: LoginSchema, response: { 200: PublicUserSchema } })
  async login(
    @Body() input: LoginInput,
    @Req() request: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply
  ) {
    const attempt = this.limits.reserve(usernameKey(input.username), request.ip);
    if ("retryAfter" in attempt) {
      reply.header("Retry-After", attempt.retryAfter);
      throw new HttpException({ code: "RATE_LIMITED", message: "尝试次数过多，请稍后重试" }, 429);
    }
    try {
      const { token, user } = await this.sessions.login(input, request.cookies[this.cookie.name]);
      reply.setCookie(this.cookie.name, token, this.cookie.options);
      attempt.release();
      return user;
    } catch (error) {
      if (!(error instanceof UnauthorizedException)) attempt.release();
      throw error;
    }
  }

  @Get(ME_PATH)
  @RouteSchema({ response: { 200: PublicUserSchema } })
  me(@Req() request: SessionRequest) {
    return request.currentUser;
  }

  @Post(LOGOUT_PATH)
  @HttpCode(204)
  logout(@Req() request: FastifyRequest, @Res({ passthrough: true }) reply: FastifyReply) {
    if (request.body !== undefined) {
      throw new BadRequestException({ code: "INVALID_INPUT", message: "退出请求不接受参数" });
    }
    this.sessions.revoke(request.cookies[this.cookie.name]);
    reply.clearCookie(this.cookie.name, this.cookie.options);
  }
}
