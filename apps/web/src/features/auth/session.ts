import { ApiError, createApiClient } from "@best-ts/shared";

const api = createApiClient(window.location.origin);

export function openSessionChannel(onChange?: () => void) {
  try {
    const channel = new BroadcastChannel("auth-session-changed");
    if (onChange) channel.addEventListener("message", onChange);
    return channel;
  } catch {
    // 不支持或被浏览器禁用时，仍由聚焦和历史恢复触发复核。
    return null;
  }
}

export function notifySessionChange(channel = openSessionChannel()) {
  try {
    channel?.postMessage(null);
  } catch {
    // 通知失败不影响服务端已确认的登录或退出。
  } finally {
    channel?.close();
  }
}

export async function readSession(signal: AbortSignal) {
  try {
    return await api.me(signal);
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) return null;
    throw error;
  }
}
