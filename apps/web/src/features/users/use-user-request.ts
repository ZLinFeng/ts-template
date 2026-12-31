import { ApiError, createApiClient } from "@best-ts/shared";
import { useLocation, useNavigate } from "@tanstack/react-router";
import { useCallback, useEffect, useState } from "react";
import { loginOptions } from "@/features/auth/redirect";

export const api = createApiClient(window.location.origin);

type RequestState<T> =
  { status: "loading" } | { status: "failed"; code?: number } | { status: "ready"; data: T };

export function useUserRequest<Query, Data>(
  request: (query: Query, signal: AbortSignal) => Promise<Data>,
  query: Query,
  onMissing?: () => void
) {
  const navigate = useNavigate();
  const href = useLocation({ select: (location) => location.href });
  const [state, setState] = useState<RequestState<Data>>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  const reload = useCallback(() => {
    setState({ status: "loading" });
    setAttempt((previous) => previous + 1);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    void request(query, signal).then(
      (data) => {
        if (!signal.aborted) setState({ status: "ready", data });
      },
      (error: unknown) => {
        if (signal.aborted) return;
        const status = error instanceof ApiError ? error.status : undefined;
        if (status === 401) {
          void navigate(loginOptions(href));
          return;
        }
        if (status === 404) onMissing?.();
        setState({ status: "failed", code: status });
      }
    );
    return () => controller.abort();
  }, [request, query, attempt, navigate, href, onMissing]);
  return { state, reload };
}
