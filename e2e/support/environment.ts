function origin(value: string) {
  const url = URL.parse(value);
  if (!url || !["http:", "https:"].includes(url.protocol) || url.href !== url.origin + "/") {
    throw new Error("E2E 地址必须是无凭据、路径、参数和片段的 HTTP(S) 来源。");
  }
  return url.origin;
}

function port(value: string | undefined, fallback: number) {
  const number = Number(value ?? fallback);
  if (!Number.isInteger(number) || number < 1 || number > 65535) {
    throw new Error("E2E 端口必须是 1 至 65535 的整数。");
  }
  return number;
}

const web = process.env.E2E_BASE_URL?.trim();
const api = process.env.E2E_API_URL?.trim();
const { E2E_ALLOW_REMOTE, E2E_STORAGE_STATE } = process.env;

if (E2E_STORAGE_STATE) throw new Error("E2E 不接受外部登录态 E2E_STORAGE_STATE。");

export const remote = Boolean(web || api);
if (remote && E2E_ALLOW_REMOTE !== "1") {
  throw new Error("设置 E2E_BASE_URL 或 E2E_API_URL 后须用 E2E_ALLOW_REMOTE=1 明示允许只读探测。");
}
if (!remote && E2E_ALLOW_REMOTE === "1") {
  throw new Error("远程只读探测缺少 E2E_BASE_URL 或 E2E_API_URL。");
}

export const webPort = port(process.env.E2E_WEB_PORT, 5273);
export const apiPort = port(process.env.E2E_API_PORT, 3100);
export const localWeb = `http://127.0.0.1:${webPort}`;
const remoteWeb = web ? origin(web) : undefined;
export const remoteApi = api ? origin(api) : remoteWeb;
