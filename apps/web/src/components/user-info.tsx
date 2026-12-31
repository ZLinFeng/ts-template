import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";

const dateFormat = new Intl.DateTimeFormat("zh-CN", {
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23"
});

export function UserTime({ value }: { value: string }) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return <>—</>;
  return (
    <time className="text-muted-foreground tabular-nums" dateTime={value}>
      {dateFormat.format(date)}
    </time>
  );
}

export function UserAvatar({ username, large = false }: { username: string; large?: boolean }) {
  return (
    <Avatar aria-hidden="true" size={large ? "lg" : "default"}>
      <AvatarFallback>{username.charAt(0).toUpperCase()}</AvatarFallback>
    </Avatar>
  );
}

export function UserStatus({ enabled }: { enabled: boolean }) {
  return <Badge variant={enabled ? "secondary" : "outline"}>{enabled ? "启用" : "停用"}</Badge>;
}
