import { argon2id, hash, verify } from "argon2";

export function usernameKey(value: string) {
  return value.trim().toLowerCase();
}

export function parseUsername(value: string) {
  const username = value.trim();
  if (!/^[a-zA-Z0-9._-]{3,32}$/.test(username)) return null;
  return { username, usernameKey: usernameKey(username) };
}

export function isValidNewPassword(password: string) {
  const length = [...password].length;
  return length >= 15 && length <= 128 && password.trim().length > 0;
}

export class InvalidPasswordError extends Error {}

export async function hashPassword(password: string) {
  if (!isValidNewPassword(password)) {
    throw new InvalidPasswordError("密码需为 15–128 个字符，不能全为空白。");
  }
  return hash(password, { type: argon2id, memoryCost: 19 * 1024, timeCost: 2, parallelism: 1 });
}

export function verifyPassword(passwordHash: string, password: string) {
  return verify(passwordHash, password);
}
