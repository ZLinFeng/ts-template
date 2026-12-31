const WINDOW_MS = 15 * 60_000;
const MAX_KEYS = 10_000;

interface Attempt {
  expiresAt: number;
}

// 单实例滑动窗口。先占用一个名额，避免异步密码校验期间的并发请求绕过限制。
class SlidingWindow {
  private readonly attempts = new Map<string, Attempt[]>();

  reserve(key: string, maximum: number) {
    const now = Date.now();
    const history = this.attempts.get(key) ?? [];
    while (history.length && history[0].expiresAt <= now) history.shift();
    if (history.length >= maximum) {
      return { retryAfter: Math.ceil((history[0].expiresAt - now) / 1000) };
    }

    this.attempts.delete(key);
    if (this.attempts.size >= MAX_KEYS) {
      const oldest = this.attempts.keys().next().value;
      if (oldest !== undefined) this.attempts.delete(oldest);
    }
    const current = { expiresAt: now + WINDOW_MS };
    history.push(current);
    this.attempts.set(key, history);

    return {
      release: () => {
        const index = history.indexOf(current);
        if (index !== -1) history.splice(index, 1);
        if (!history.length && this.attempts.get(key) === history) this.attempts.delete(key);
      }
    };
  }
}

export class LoginLimit {
  private readonly sources = new SlidingWindow();
  private readonly usernames = new SlidingWindow();

  reserve(usernameKey: string, ip: string) {
    const source = this.sources.reserve(ip, 60);
    if (source.retryAfter !== undefined) return source;
    const user = this.usernames.reserve(usernameKey, 10);
    if (user.retryAfter !== undefined) {
      source.release();
      return user;
    }
    return {
      release: () => {
        user.release();
        source.release();
      }
    };
  }
}
