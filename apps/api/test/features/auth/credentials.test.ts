import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  hashPassword,
  isValidNewPassword,
  parseUsername,
  usernameKey,
  verifyPassword
} from "../../../src/features/auth/credentials.ts";

describe("administrator credentials", () => {
  it("preserves the trimmed ASCII username and normalizes the lookup key", () => {
    for (const username of ["Ab9", "AA_-9.Z", "X".repeat(32)]) {
      expect(parseUsername(` \t${username}  `)).toEqual({
        username,
        usernameKey: username.toLowerCase()
      });
    }
    expect(usernameKey(" A_ ")).toBe("a_");
  });

  it("rejects blank, malformed and out-of-range usernames before case folding", () => {
    for (const value of ["", " \t", "ab", "A".repeat(33), "A A", "a/b", "中文名", "Kelvin"]) {
      expect(parseUsername(value)).toBeNull();
    }
  });

  it("counts 15–128 Unicode code points, including surrounding spaces, and rejects blanks", () => {
    for (const size of [15, 128]) {
      expect(isValidNewPassword("🔑".repeat(size))).toBe(true);
    }
    expect(isValidNewPassword(` ${"字".repeat(13)} `)).toBe(true);
    for (const value of ["", " ".repeat(20), "🔑".repeat(14), "🔑".repeat(129)]) {
      expect(isValidNewPassword(value)).toBe(false);
    }
  });

  it("refuses to hash out-of-policy passwords", async () => {
    for (const password of ["", " ".repeat(20), "🔑".repeat(14), "🔑".repeat(129)]) {
      const rejected = await hashPassword(password).then(
        () => false,
        () => true
      );
      expect(rejected).toBe(true);
    }
  });

  it("verifies only the original password with independent Argon2id salts", async () => {
    const password = ` ${randomUUID()} `;
    const first = await hashPassword(password);
    const second = await hashPassword(password);
    for (const digest of [first, second]) {
      expect(digest.startsWith("$argon2id$v=19$m=19456,t=2,p=1$")).toBe(true);
      expect(digest.includes(password)).toBe(false);
      expect(await verifyPassword(digest, password)).toBe(true);
      expect(await verifyPassword(digest, password.trim())).toBe(false);
    }
    expect(first.split("$")[4] !== second.split("$")[4]).toBe(true);
  });
});
