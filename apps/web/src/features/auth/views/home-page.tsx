import type { PublicUser } from "@best-ts/shared";
import { Link } from "@tanstack/react-router";
import {
  CalendarDaysIcon,
  ChevronRightIcon,
  UserRoundCheckIcon,
  UserRoundMinusIcon,
  UsersRoundIcon
} from "lucide-react";
import { useState } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Item,
  ItemActions,
  ItemContent,
  ItemGroup,
  ItemMedia,
  ItemTitle
} from "@/components/ui/item";
import { UserAvatar, UserStatus, UserTime } from "@/components/user-info";

const userLinks = [
  { label: "全部用户", icon: UsersRoundIcon, search: {} },
  { label: "已启用用户", icon: UserRoundCheckIcon, search: { enabled: true } },
  { label: "已停用用户", icon: UserRoundMinusIcon, search: { enabled: false } }
];

export function HomePage({ user }: { user: PublicUser }) {
  const [today] = useState(() => new Date());
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-semibold tracking-tight">首页</h1>
        <time
          dateTime={today.toISOString()}
          className="flex items-center gap-2 text-sm text-muted-foreground"
        >
          <CalendarDaysIcon aria-hidden="true" className="size-4" />
          {today.toLocaleDateString("zh-CN", { dateStyle: "full" })}
        </time>
      </div>
      <section aria-label="当前账号">
        <Card className="lg:flex-row lg:items-center lg:justify-between">
          <CardHeader className="flex min-w-0 items-center gap-3 lg:flex-1">
            <UserAvatar username={user.username} large />
            <div className="flex min-w-0 flex-col gap-2">
              <CardTitle>
                <h2 className="wrap-anywhere">欢迎回来，{user.displayName || user.username}</h2>
              </CardTitle>
              <CardDescription className="flex items-center gap-2">
                管理员
                <UserStatus enabled={user.enabled} />
              </CardDescription>
            </div>
          </CardHeader>
          <CardContent className="shrink-0">
            <dl className="grid gap-3 text-sm sm:grid-cols-2 sm:gap-10">
              <div className="flex flex-wrap justify-between gap-1 sm:flex-col">
                <dt>账号创建时间</dt>
                <dd>
                  <UserTime value={user.createdAt} />
                </dd>
              </div>
              <div className="flex flex-wrap justify-between gap-1 sm:flex-col">
                <dt>账号更新时间</dt>
                <dd>
                  <UserTime value={user.updatedAt} />
                </dd>
              </div>
            </dl>
          </CardContent>
        </Card>
      </section>
      <section aria-labelledby="user-links" className="flex flex-col gap-4">
        <h2 id="user-links" className="text-lg font-semibold">
          用户管理
        </h2>
        <ItemGroup className="grid gap-4 lg:grid-cols-3">
          {userLinks.map(({ label, icon: Icon, search }) => (
            <li key={label}>
              <Item asChild variant="outline">
                <Link to="/auth/users" search={search}>
                  <ItemMedia variant="icon">
                    <Icon aria-hidden="true" />
                  </ItemMedia>
                  <ItemContent>
                    <ItemTitle>{label}</ItemTitle>
                  </ItemContent>
                  <ItemActions>
                    <ChevronRightIcon aria-hidden="true" className="size-4" />
                  </ItemActions>
                </Link>
              </Item>
            </li>
          ))}
        </ItemGroup>
      </section>
    </div>
  );
}
