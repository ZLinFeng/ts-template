import { Type, type Static } from "@sinclair/typebox";
import { PublicUserSchema } from "./auth.ts";

export const USERS_PATH = "/api/users";
export const USER_SEARCH_PATTERN = /^[A-Za-z0-9._-]{0,32}$/;
const PageSchema = Type.Integer({ minimum: 1, maximum: Number.MAX_SAFE_INTEGER });
const PageSizeSchema = Type.Integer({ minimum: 1, maximum: 100 });

export const UserListQuerySchema = Type.Object(
  {
    q: Type.Optional(Type.String({ pattern: USER_SEARCH_PATTERN.source })),
    enabled: Type.Optional(Type.Boolean()),
    page: Type.Optional(PageSchema),
    pageSize: Type.Optional(PageSizeSchema)
  },
  { additionalProperties: false }
);

export const UserListSchema = Type.Object(
  {
    items: Type.Array(PublicUserSchema),
    total: Type.Integer({ minimum: 0 }),
    page: PageSchema,
    pageSize: PageSizeSchema
  },
  { additionalProperties: false }
);

export type UserList = Static<typeof UserListSchema>;
export type UserListQuery = Static<typeof UserListQuerySchema>;
