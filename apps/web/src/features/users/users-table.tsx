import type { PublicUser } from "@best-ts/shared";
import { ChevronRightIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow
} from "@/components/ui/table";
import { UserAvatar, UserStatus, UserTime } from "@/components/user-info";

export interface UserSelection {
  id: string;
  trigger: HTMLButtonElement;
}

interface UsersTableProps {
  users: PublicUser[];
  onSelect: (selection: UserSelection) => void;
}

export function UsersTable({ users, onSelect }: UsersTableProps) {
  return (
    <Table aria-label="用户列表" className="table-fixed">
      <TableHeader className="bg-muted">
        <TableRow>
          <TableHead className="sm:w-[30%]">用户名</TableHead>
          <TableHead className="hidden sm:table-cell">显示名</TableHead>
          <TableHead className="w-20 sm:w-24 xl:w-[16%]">状态</TableHead>
          <TableHead className="hidden w-44 lg:table-cell xl:w-[24%]">创建时间</TableHead>
          <TableHead className="w-14 text-center sm:w-24">操作</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {users.map((user) => (
          <TableRow key={user.id}>
            <TableCell>
              <div className="flex items-center gap-2">
                <UserAvatar username={user.username} />
                <Button
                  aria-haspopup="dialog"
                  onClick={(event) => onSelect({ id: user.id, trigger: event.currentTarget })}
                  variant="link"
                  className="h-auto min-w-0 shrink px-0 text-left wrap-anywhere whitespace-normal"
                >
                  {user.username}
                </Button>
              </div>
            </TableCell>
            <TableCell className="hidden wrap-anywhere whitespace-normal sm:table-cell">
              {user.displayName || "—"}
            </TableCell>
            <TableCell>
              <UserStatus enabled={user.enabled} />
            </TableCell>
            <TableCell className="hidden lg:table-cell">
              <UserTime value={user.createdAt} />
            </TableCell>
            <TableCell className="text-center">
              <Button
                aria-haspopup="dialog"
                aria-label={`查看 ${user.username} 的详情`}
                variant="ghost"
                size="sm"
                onClick={(event) => onSelect({ id: user.id, trigger: event.currentTarget })}
              >
                <span className="hidden sm:inline">详情</span>
                <ChevronRightIcon data-icon="inline-end" aria-hidden="true" />
              </Button>
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
