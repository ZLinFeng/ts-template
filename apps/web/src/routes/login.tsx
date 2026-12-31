import { createFileRoute, redirect, useRouter } from "@tanstack/react-router";
import { useEffect } from "react";
import { PROJECT_NAME } from "@/app/brand";
import { SessionError } from "@/features/auth/components/session-error";
import { usersTarget, validateLoginSearch } from "@/features/auth/redirect";
import { notifySessionChange, readSession } from "@/features/auth/session";
import { LoginPage } from "@/features/auth/views/login-page";

export const Route = createFileRoute("/login")({
  validateSearch: validateLoginSearch,
  errorComponent: SessionError,
  beforeLoad: async ({ abortController }) => {
    if (await readSession(abortController.signal)) {
      throw redirect({ to: "/", replace: true });
    }
  },
  head: () => ({ meta: [{ title: `登录 · ${PROJECT_NAME}` }] }),
  component: Login
});

function Login() {
  const router = useRouter();
  const { redirect } = Route.useSearch();
  const navigate = Route.useNavigate();
  const search = usersTarget(redirect);
  useEffect(() => {
    const restore = (event: PageTransitionEvent) => {
      if (event.persisted) void router.invalidate({ forcePending: true });
    };
    window.addEventListener("pageshow", restore);
    return () => window.removeEventListener("pageshow", restore);
  }, [router]);

  return (
    <LoginPage
      onSuccess={() => {
        notifySessionChange();
        return search
          ? navigate({ to: "/auth/users", search, replace: true })
          : navigate({ to: "/", replace: true });
      }}
    />
  );
}
