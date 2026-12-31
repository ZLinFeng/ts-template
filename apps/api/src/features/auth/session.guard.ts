import { HEALTH_PATH, LOGIN_PATH, LOGOUT_PATH, type PublicUser } from "@best-ts/shared";
import {
  Inject,
  Injectable,
  UnauthorizedException,
  type CanActivate,
  type ExecutionContext
} from "@nestjs/common";
import type { FastifyRequest } from "fastify";
import { APP_CONFIG, type AppConfig } from "../../config/index.ts";
import { sessionCookie } from "./http.ts";
import { Sessions } from "./sessions.ts";

export type SessionRequest = FastifyRequest & { currentUser: PublicUser };

@Injectable()
export class SessionGuard implements CanActivate {
  private readonly cookieName;

  constructor(
    @Inject(Sessions) private readonly sessions: Sessions,
    @Inject(APP_CONFIG) config: AppConfig
  ) {
    this.cookieName = sessionCookie(config.security).name;
  }

  canActivate(context: ExecutionContext) {
    const request = context.switchToHttp().getRequest<SessionRequest>();
    const route = request.routeOptions.url;
    if (route === HEALTH_PATH || route === LOGIN_PATH || route === LOGOUT_PATH) return true;
    const user = this.sessions.current(request.cookies[this.cookieName]);
    if (!user) throw new UnauthorizedException({ code: "UNAUTHENTICATED", message: "请重新登录" });
    request.currentUser = user;
    return true;
  }
}
