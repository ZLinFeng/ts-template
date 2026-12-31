import { Link } from "@tanstack/react-router";
import { ChevronRight, LayoutDashboard, ShieldCheck } from "lucide-react";
import { useState } from "react";
import { PROJECT_NAME } from "@/app/brand";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import {
  SidebarGroup,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuSub,
  SidebarMenuSubButton,
  SidebarMenuSubItem,
  useSidebar
} from "@/components/ui/sidebar";

export function NavWorkspace({ usersActive }: { usersActive: boolean }) {
  const { isMobile, open, setOpenMobile } = useSidebar();
  const closeNavigation = () => setOpenMobile(false);

  return (
    <SidebarGroup>
      <SidebarGroupLabel asChild>
        <Link
          to="/"
          activeOptions={{ exact: true }}
          onClick={closeNavigation}
          tabIndex={!isMobile && !open ? -1 : undefined}
        >
          <span className="truncate">{PROJECT_NAME}</span>
        </Link>
      </SidebarGroupLabel>
      <SidebarMenu>
        <SidebarMenuItem>
          <SidebarMenuButton asChild isActive={!usersActive} tooltip="首页">
            <Link to="/" activeOptions={{ exact: true }} onClick={closeNavigation}>
              <LayoutDashboard />
              <span>首页</span>
            </Link>
          </SidebarMenuButton>
        </SidebarMenuItem>
        <NavAuth key={String(usersActive)} usersActive={usersActive} />
      </SidebarMenu>
    </SidebarGroup>
  );
}

function NavAuth({ usersActive }: { usersActive: boolean }) {
  const { isMobile, open, setOpen, setOpenMobile } = useSidebar();
  const [expanded, setExpanded] = useState(usersActive);
  const collapsed = !isMobile && !open;

  return (
    <Collapsible
      asChild
      className="group/collapsible"
      open={!collapsed && expanded}
      onOpenChange={(next) => {
        if (collapsed) setOpen(true);
        setExpanded(next);
      }}
    >
      <SidebarMenuItem>
        <CollapsibleTrigger asChild>
          <SidebarMenuButton tooltip="Auth" isActive={usersActive && (collapsed || !expanded)}>
            <ShieldCheck />
            <span>Auth</span>
            <ChevronRight className="ml-auto transition-transform duration-200 group-data-[state=open]/collapsible:rotate-90" />
          </SidebarMenuButton>
        </CollapsibleTrigger>
        <CollapsibleContent>
          <SidebarMenuSub>
            <SidebarMenuSubItem>
              <SidebarMenuSubButton asChild isActive={usersActive}>
                <Link
                  to="/auth/users"
                  onClick={() => setOpenMobile(false)}
                  activeOptions={{ exact: true, includeSearch: false }}
                >
                  <span>Users</span>
                </Link>
              </SidebarMenuSubButton>
            </SidebarMenuSubItem>
          </SidebarMenuSub>
        </CollapsibleContent>
      </SidebarMenuItem>
    </Collapsible>
  );
}
