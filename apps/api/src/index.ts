import { buildApp } from "./app.ts";
import { ConfigError, loadConfig } from "./config/index.ts";

async function main() {
  const config = loadConfig();
  const app = await buildApp({ config });
  const { log } = app.getHttpAdapter().getInstance();

  log.info({ env: config.env, sourceFile: config.sourceFile }, "configuration loaded");
  app.enableShutdownHooks(["SIGINT", "SIGTERM"]);

  try {
    await app.listen(config.server.port, config.server.host);
  } catch (error) {
    await app.close();
    throw error;
  }
}

try {
  await main();
} catch (error) {
  const prefix = error instanceof ConfigError ? "Configuration error" : "Failed to start API";
  const detail =
    error instanceof ConfigError
      ? error.message
      : error instanceof Error
        ? (error.stack ?? error.message)
        : String(error);

  process.stderr.write(`${prefix}:\n${detail}\n`);
  process.exitCode = 1;
}
