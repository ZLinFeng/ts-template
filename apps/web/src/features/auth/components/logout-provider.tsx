import { createApiClient } from "@best-ts/shared";
import { createContext, useContext, useState, type ReactNode } from "react";

const api = createApiClient(window.location.origin);
type LogoutStatus = "idle" | "pending" | "failed";
const LogoutContext = createContext<{ status: LogoutStatus; logout: () => Promise<void> } | null>(
  null
);

export function LogoutProvider({
  children,
  onLogout
}: {
  children: ReactNode;
  onLogout: () => Promise<void>;
}) {
  const [status, setStatus] = useState<LogoutStatus>("idle");

  async function logout() {
    if (status === "pending") return;
    setStatus("pending");
    try {
      await api.logout();
      await onLogout();
    } catch {
      setStatus("failed");
    }
  }

  return <LogoutContext value={{ status, logout }}>{children}</LogoutContext>;
}

export function useLogout() {
  const context = useContext(LogoutContext);
  if (!context) throw new Error("useLogout requires LogoutProvider");
  return context;
}
