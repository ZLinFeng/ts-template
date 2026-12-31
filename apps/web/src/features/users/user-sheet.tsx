import type { PublicUser } from "@best-ts/shared";
import { UserRoundXIcon } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Separator } from "@/components/ui/separator";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Spinner } from "@/components/ui/spinner";
import { UserAvatar, UserStatus, UserTime } from "@/components/user-info";
import { RequestError } from "./request-error";
import { api, useUserRequest } from "./use-user-request";

interface UserSheetProps {
  id: string;
  onRestoreFocus: () => void;
  onClose: () => void;
  onMissing: () => void;
}

export function UserSheet({ id, onRestoreFocus, onClose, onMissing }: UserSheetProps) {
  const { state, reload } = useUserRequest(api.getUser, id, onMissing);
  return (
    <Sheet
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <SheetContent
        aria-describedby={undefined}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          onRestoreFocus();
        }}
        className="w-full overflow-y-auto"
      >
        <SheetHeader>
          <SheetTitle>用户详情</SheetTitle>
        </SheetHeader>
        {state.status === "loading" && (
          <output className="flex items-center justify-center gap-2 py-16 text-sm text-muted-foreground">
            <Spinner aria-hidden="true" />
            正在加载用户详情…
          </output>
        )}
        {state.status === "failed" &&
          (state.code === 404 ? (
            <div className="px-4">
              <Alert>
                <UserRoundXIcon aria-hidden="true" />
                <AlertDescription>该用户已不存在</AlertDescription>
              </Alert>
            </div>
          ) : (
            <RequestError
              message={state.code === 403 ? "请求受限，请检查访问权限" : "用户详情加载失败"}
              retry={reload}
            />
          ))}
        {state.status === "ready" && <UserDetails user={state.data} />}
      </SheetContent>
    </Sheet>
  );
}

function UserDetails({ user }: { user: PublicUser }) {
  return (
    <div className="flex flex-col gap-4 px-4 pb-4">
      <div className="flex items-center gap-3">
        <UserAvatar username={user.username} large />
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <p className="text-sm text-muted-foreground">用户名</p>
          <p className="font-medium wrap-anywhere">{user.username}</p>
        </div>
        <UserStatus enabled={user.enabled} />
      </div>
      <Separator />
      <dl className="grid grid-cols-[auto_minmax(0,1fr)] items-baseline gap-4 text-sm wrap-anywhere [&_dd]:text-right [&_dt]:text-muted-foreground">
        <dt>显示名</dt>
        <dd>{user.displayName || "—"}</dd>
        <dt>创建时间</dt>
        <dd>
          <UserTime value={user.createdAt} />
        </dd>
        <dt>更新时间</dt>
        <dd>
          <UserTime value={user.updatedAt} />
        </dd>
      </dl>
    </div>
  );
}
