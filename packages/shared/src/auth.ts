import { Type, type Static } from "@sinclair/typebox";

export const LOGIN_PATH = "/api/auth/login";
export const LOGOUT_PATH = "/api/auth/logout";
export const ME_PATH = "/api/auth/me";
export const WRITE_HEADERS = { "X-Requested-With": "XMLHttpRequest" } as const;

export const LoginSchema = Type.Object(
  {
    username: Type.String({ minLength: 1, maxLength: 128, pattern: "\\S" }),
    password: Type.String({ minLength: 1, maxLength: 128 })
  },
  { additionalProperties: false }
);

export const PublicUserSchema = Type.Object(
  {
    id: Type.String({ minLength: 1 }),
    username: Type.String({ minLength: 3, maxLength: 32 }),
    displayName: Type.Union([Type.String({ maxLength: 64 }), Type.Null()]),
    enabled: Type.Boolean(),
    version: Type.Integer({ minimum: 1 }),
    createdAt: Type.String(),
    updatedAt: Type.String()
  },
  { additionalProperties: false }
);

export type LoginInput = Static<typeof LoginSchema>;
export type PublicUser = Static<typeof PublicUserSchema>;

export const ErrorResponseSchema = Type.Object(
  { code: Type.String({ minLength: 1 }), message: Type.String({ minLength: 1 }) },
  { additionalProperties: false }
);
export type ErrorResponse = Static<typeof ErrorResponseSchema>;
