export {
  APP_ROOT,
  ConfigError,
  DEFAULT_CONFIG,
  DEFAULT_CONFIG_DIR,
  loadConfig,
  resolveConfig,
  type LoadConfigOptions,
  type ResolveConfigInput
} from "./load.ts";
export const APP_CONFIG = Symbol("APP_CONFIG");
export {
  LOG_LEVELS,
  type AppConfig,
  type ConfigFile,
  type ConfigSections,
  type DatabaseConfig,
  type LoggerConfig,
  type LogLevel,
  type SecurityConfig,
  type ServerConfig
} from "./schema.ts";
