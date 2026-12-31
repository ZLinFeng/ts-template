import {
  PublicUserSchema,
  USERS_PATH,
  UserListQuerySchema,
  UserListSchema,
  type UserList
} from "@best-ts/shared";
import {
  BadRequestException,
  Controller,
  Get,
  Inject,
  NotFoundException,
  Param,
  Query
} from "@nestjs/common";
import { RouteSchema } from "@nestjs/platform-fastify";
import { Check } from "@sinclair/typebox/value";
import { DATABASE, readTransaction, type Database } from "../../database.ts";
import { usernameKey } from "../auth/credentials.ts";
import { publicUser } from "../auth/sessions.ts";

const publicColumns = "id, username, display_name, enabled, version, created_at, updated_at";

function invalidQuery() {
  return new BadRequestException({ code: "INVALID_INPUT", message: "请求参数无效" });
}

// 在会话守卫之后校验，避免匿名请求通过参数错误绕过统一的 401 响应。
function parseQuery(raw: Record<string, unknown>) {
  const query = { ...raw };
  if (typeof query.q === "string") query.q = query.q.trim();
  if (query.enabled === "true" || query.enabled === "false") {
    query.enabled = query.enabled === "true";
  }
  for (const key of ["page", "pageSize"]) {
    const value = query[key];
    if (typeof value === "string" && /^[1-9][0-9]*$/.test(value)) query[key] = Number(value);
  }
  if (!Check(UserListQuerySchema, query)) throw invalidQuery();
  return query;
}

@Controller(USERS_PATH)
export class UsersController {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  @Get()
  @RouteSchema({ response: { 200: UserListSchema } })
  list(@Query() raw: Record<string, unknown>): UserList {
    const { q, enabled, page = 1, pageSize = 20 } = parseQuery(raw);
    const predicates: string[] = [];
    const params: (string | number)[] = [];
    if (q) {
      predicates.push("instr(username_key, ?) > 0");
      params.push(usernameKey(q));
    }
    if (enabled !== undefined) {
      predicates.push("enabled = ?");
      params.push(Number(enabled));
    }
    const where = predicates.length ? "WHERE " + predicates.join(" AND ") : "";
    return readTransaction(this.db, () => {
      const total = Number(
        this.db.prepare(`SELECT count(*) AS n FROM users ${where}`).get(...params)?.n
      );
      const rows = this.db
        .prepare(
          `SELECT ${publicColumns} FROM users ${where} ORDER BY created_at DESC, id DESC LIMIT ? OFFSET ?`
        )
        .all(...params, pageSize, (page - 1) * pageSize);
      return { items: rows.map(publicUser), total, page, pageSize };
    });
  }

  @Get(":id")
  @RouteSchema({ response: { 200: PublicUserSchema } })
  detail(@Param("id") id: string, @Query() query: Record<string, unknown>) {
    if (Object.keys(query).length) throw invalidQuery();
    const row = this.db.prepare(`SELECT ${publicColumns} FROM users WHERE id = ?`).get(id);
    if (!row) throw new NotFoundException({ code: "USER_NOT_FOUND", message: "用户不存在" });
    return publicUser(row);
  }
}
