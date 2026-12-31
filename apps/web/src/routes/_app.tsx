import {
  createFileRoute,
  Outlet,
  redirect,
  useRouter,
  useRouterState
} from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { AdminLayout } from "@/app/layout/admin-layout";
import { SidebarProvider } from "@/components/ui/sidebar";
import { Spinner } from "@/components/ui/spinner";
import { LogoutProvider } from "@/features/auth/components/logout-provider";
import { SessionError } from "@/features/auth/components/session-error";
import { loginOptions } from "@/features/auth/redirect";
import { notifySessionChange, openSessionChannel, readSession } from "@/features/auth/session";

export const Route = createFileRoute("/_app")({
  errorComponent: SessionError,
  beforeLoad: async ({ abortController, location }) => {
    const user = await readSession(abortController.signal);
    if (!user) {
      throw redirect(loginOptions(location.href));
    }
    return { user };
  },
  component: AuthenticatedLayout
});

function AuthenticatedLayout() {
  const router = useRouter();
  const { user } = Route.useRouteContext();
  const navigate = Route.useNavigate();
  const isLoading = useRouterState({ select: (state) => state.isLoading });
  const [cached, setCached] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [teamIndex, setTeamIndex] = useState(0);
  const channel = useRef<BroadcastChannel | null>(null);
  useEffect(() => {
    const refresh = () => void router.invalidate({ forcePending: true });
    channel.current = openSessionChannel(refresh);
    const hide = (event: PageTransitionEvent) => {
      channel.current?.close();
      channel.current = null;
      // 浏览器可能在 pagehide 回调结束后立即冻结页面。
      if (event.persisted) flushSync(() => setCached(true));
    };
    const restore = (event: PageTransitionEvent) => {
      if (!event.persisted) return;
      channel.current ??= openSessionChannel(refresh);
      refresh();
      setCached(false);
    };
    window.addEventListener("focus", refresh);
    window.addEventListener("pagehide", hide);
    window.addEventListener("pageshow", restore);
    return () => {
      channel.current?.close();
      window.removeEventListener("focus", refresh);
      window.removeEventListener("pagehide", hide);
      window.removeEventListener("pageshow", restore);
    };
  }, [router]);

  function onLogout() {
    notifySessionChange(channel.current);
    return navigate({ to: "/login", replace: true });
  }

  return (
    <LogoutProvider key={user.id} onLogout={onLogout}>
      {cached || isLoading ? (
        <output className="flex min-h-svh w-full items-center justify-center gap-2 text-sm text-muted-foreground">
          <Spinner aria-hidden="true" />
          正在确认登录状态…
        </output>
      ) : (
        <SidebarProvider open={sidebarOpen} onOpenChange={setSidebarOpen}>
          <AdminLayout username={user.username} teamIndex={teamIndex} onTeamChange={setTeamIndex}>
            <Outlet />
          </AdminLayout>
        </SidebarProvider>
      )}
    </LogoutProvider>
  );
}
