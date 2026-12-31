import { useMatchRoute } from "@tanstack/react-router";
import { CircleAlertIcon } from "lucide-react";
import type { ReactNode } from "react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator
} from "@/components/ui/breadcrumb";
import { Separator } from "@/components/ui/separator";
import { SidebarInset, SidebarTrigger } from "@/components/ui/sidebar";
import { useLogout } from "@/features/auth/components/logout-provider";
import { AppSidebar, type AppSidebarProps } from "./app-sidebar";

export function AdminLayout({
  children,
  ...sidebar
}: Omit<AppSidebarProps, "usersActive"> & { children: ReactNode }) {
  const matchRoute = useMatchRoute();
  const usersActive = !!matchRoute({ to: "/auth/users" });
  const { status } = useLogout();

  return (
    <>
      <AppSidebar {...sidebar} usersActive={usersActive} />
      <SidebarInset className="min-w-0">
        <header className="flex h-16 shrink-0 items-center gap-2 transition-[width,height] ease-linear group-has-data-[collapsible=icon]/sidebar-wrapper:h-12">
          <div className="flex items-center gap-2 px-4">
            <SidebarTrigger className="-ml-1" />
            <Separator orientation="vertical" className="mr-2 data-[orientation=vertical]:h-4" />
            <Breadcrumb aria-label="面包屑">
              <BreadcrumbList>
                {usersActive && (
                  <>
                    <BreadcrumbItem className="hidden md:block">Auth</BreadcrumbItem>
                    <BreadcrumbSeparator className="hidden md:block" />
                  </>
                )}
                <BreadcrumbItem>
                  <BreadcrumbPage>{usersActive ? "Users" : "首页"}</BreadcrumbPage>
                </BreadcrumbItem>
              </BreadcrumbList>
            </Breadcrumb>
          </div>
        </header>
        <div className="flex flex-1 flex-col gap-4 p-4 pt-0">
          {status === "failed" && (
            <Alert variant="destructive">
              <CircleAlertIcon aria-hidden="true" />
              <AlertDescription>退出登录失败，请重试</AlertDescription>
            </Alert>
          )}
          {children}
        </div>
      </SidebarInset>
    </>
  );
}
