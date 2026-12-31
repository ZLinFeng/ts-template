import { describe, expect, it } from "vitest";
import { ConfigError, loadConfig, resolveConfig } from "../../src/config/index.ts";

describe("web security settings", () => {
  it("defaults to Vite locally and leaves writes disabled in production until configured", () => {
    expect(loadConfig({ env: "development", envVars: {} }).security.webOrigin).toBe(
      "http://127.0.0.1:5173"
    );
    expect(loadConfig({ env: "production", envVars: {} }).security.webOrigin).toBe("");
    const config = resolveConfig({
      env: "production",
      file: { security: { webOrigin: "https://example.org" } },
      envVars: { API_WEB_ORIGIN: "https://admin.example.org:9443" }
    });
    expect(config.security.webOrigin).toBe("https://admin.example.org:9443");
    expect(Object.isFrozen(config.security)).toBe(true);
  });

  it.each([
    ["production", "http://localhost:5173"],
    ["development", "http://example.org"],
    ["test", "http://127.0.0.1.attacker.invalid"],
    ["test", "http://user@localhost"],
    ["development", "https://example.org/login"],
    ["test", "null"]
  ])("rejects %s origin %s", (env, origin) => {
    expect(() => resolveConfig({ env, envVars: { API_WEB_ORIGIN: origin } })).toThrow(ConfigError);
  });

  it("only accepts explicit proxy addresses and CIDR ranges", () => {
    expect(resolveConfig({ env: "test" }).security.trustedProxies).toEqual([]);
    const config = resolveConfig({
      env: "production",
      envVars: {
        API_TRUSTED_PROXIES: "127.0.0.1, 192.0.2.0/24, ::1"
      }
    });
    expect(config.security.trustedProxies).toEqual(["127.0.0.1", "192.0.2.0/24", "::1"]);
    expect(Object.isFrozen(config.security.trustedProxies)).toBe(true);
    for (const invalid of ["true", "1", "192.0.2.0/38", "127.0.0.1/test", "0.0.0.0/0"]) {
      expect(() =>
        resolveConfig({ env: "production", envVars: { API_TRUSTED_PROXIES: invalid } })
      ).toThrow(ConfigError);
    }
  });
});
