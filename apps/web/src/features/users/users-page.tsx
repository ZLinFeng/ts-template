import type { UserList, UserListQuery } from "@best-ts/shared";
import {
  ChevronLeftIcon,
  ChevronRightIcon,
  RefreshCwIcon,
  SearchIcon,
  SearchXIcon
} from "lucide-react";
import { useEffect, useRef, useState, type Ref } from "react";
import { Button } from "@/components/ui/button";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle
} from "@/components/ui/empty";
import { Field, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { RequestError } from "./request-error";
import { validateUserSearch } from "./search";
import { api, useUserRequest } from "./use-user-request";
import { UserSheet } from "./user-sheet";
import { UsersTable, type UserSelection } from "./users-table";

interface UsersProps {
  query: UserListQuery;
  onSearch: (search: UserListQuery, replace?: boolean) => void;
}

export function UsersPage({ query, onSearch }: UsersProps) {
  const searchInput = useRef<HTMLInputElement>(null);
  const [selected, setSelected] = useState<UserSelection>();
  const { state, reload } = useUserRequest(api.listUsers, query);
  const result = state.status === "ready" ? state.data : null;
  const pages = result ? Math.max(1, Math.ceil(result.total / result.pageSize)) : 1;
  const outOfRange = !!result && result.page > pages;
  const data = outOfRange ? null : result;

  useEffect(() => {
    // 先让管理员看到详情中目标已删除的提示，关闭后再替换越界页。
    if (outOfRange && !selected) {
      onSearch({ ...query, page: pages === 1 ? undefined : pages }, true);
    }
  }, [outOfRange, selected, pages, query, onSearch]);

  return (
    <div className="flex min-w-0 flex-col gap-6">
      <div className="flex items-center justify-between gap-4">
        <div className="flex flex-col gap-1">
          <h1 className="text-2xl font-semibold tracking-tight">Users</h1>
          <p className="text-sm text-muted-foreground">查看用户资料和账号状态</p>
        </div>
        <Button variant="outline" onClick={reload} disabled={state.status === "loading"}>
          {state.status === "loading" ? (
            <Spinner data-icon="inline-start" aria-hidden="true" />
          ) : (
            <RefreshCwIcon data-icon="inline-start" aria-hidden="true" />
          )}
          刷新
        </Button>
      </div>
      <div className="flex flex-col gap-4">
        <UsersFilters inputRef={searchInput} query={query} onSearch={onSearch} />
        <div className="overflow-hidden rounded-lg border">
          {state.status === "failed" ? (
            <RequestError
              message={state.code === 403 ? "请求受限，请检查访问权限" : "用户列表加载失败"}
              retry={reload}
            />
          ) : !data ? (
            <UsersLoading />
          ) : data.items.length > 0 ? (
            <UsersTable users={data.items} onSelect={setSelected} />
          ) : (
            <Empty aria-live="polite" className="min-h-64">
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <SearchXIcon aria-hidden="true" />
                </EmptyMedia>
                <EmptyTitle>没有匹配的用户</EmptyTitle>
                <EmptyDescription>
                  {query.q || query.enabled !== undefined
                    ? "请尝试其他用户名或重置筛选条件。"
                    : "当前没有可显示的用户。"}
                </EmptyDescription>
              </EmptyHeader>
            </Empty>
          )}
        </div>
        {data && (
          <Pagination
            data={data}
            pages={pages}
            onPage={(page) => onSearch({ ...query, page: page === 1 ? undefined : page })}
          />
        )}
      </div>
      {selected && (
        <UserSheet
          id={selected.id}
          onClose={() => setSelected(undefined)}
          onMissing={reload}
          onRestoreFocus={() => {
            const target = selected.trigger.isConnected ? selected.trigger : searchInput.current;
            target?.focus();
          }}
        />
      )}
    </div>
  );
}

function UsersFilters({
  query,
  onSearch,
  inputRef
}: UsersProps & { inputRef: Ref<HTMLInputElement> }) {
  const [invalid, setInvalid] = useState(false);
  return (
    <form
      aria-label="搜索用户"
      onSubmit={(event) => {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        const q = String(form.get("q")).trim();
        const next = validateUserSearch({
          q,
          enabled: form.get("enabled"),
          pageSize: query.pageSize
        });
        if (q && !next.q) {
          setInvalid(true);
          return;
        }
        onSearch(next);
      }}
    >
      <FieldGroup className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-2 sm:grid-cols-[minmax(0,20rem)_8rem_auto] sm:justify-start">
        <Field data-invalid={invalid} className="col-span-full sm:col-span-1">
          <FieldLabel htmlFor="user-search" className="sr-only">
            用户名
          </FieldLabel>
          <InputGroup>
            <InputGroupInput
              ref={inputRef}
              id="user-search"
              type="search"
              name="q"
              placeholder="搜索用户名"
              defaultValue={query.q}
              aria-invalid={invalid}
              aria-describedby={invalid ? "q-error" : undefined}
              onChange={() => setInvalid(false)}
            />
            <InputGroupAddon>
              <SearchIcon aria-hidden="true" />
            </InputGroupAddon>
          </InputGroup>
          {invalid && (
            <FieldError id="q-error">
              搜索词最多 32 个字符，仅支持英文字母、数字、点、下划线和短横线。
            </FieldError>
          )}
        </Field>
        <Field>
          <FieldLabel htmlFor="user-status" className="sr-only">
            状态
          </FieldLabel>
          <NativeSelect
            id="user-status"
            name="enabled"
            defaultValue={String(query.enabled ?? "")}
            onChange={(event) => event.currentTarget.form?.requestSubmit()}
          >
            <NativeSelectOption value="">全部状态</NativeSelectOption>
            <NativeSelectOption value="true">启用</NativeSelectOption>
            <NativeSelectOption value="false">停用</NativeSelectOption>
          </NativeSelect>
        </Field>
        <div className="flex gap-2">
          <Button type="submit">搜索</Button>
          {(query.q || query.enabled !== undefined) && (
            <Button
              type="button"
              variant="ghost"
              onClick={() => onSearch({ pageSize: query.pageSize })}
            >
              重置
            </Button>
          )}
        </div>
      </FieldGroup>
    </form>
  );
}

function UsersLoading() {
  return (
    <div className="flex flex-col gap-4 p-4">
      <output className="sr-only">正在加载用户列表…</output>
      {[0, 1, 2, 3].map((index) => (
        <div key={index} className="flex items-center gap-3" aria-hidden="true">
          <Skeleton className="size-8 shrink-0 rounded-full" />
          <Skeleton className="h-4 w-1/4" />
          <Skeleton className="ml-auto h-5 w-14 rounded-full" />
          <Skeleton className="mx-auto hidden h-4 w-32 lg:block" />
          <Skeleton className="h-4 w-10" />
        </div>
      ))}
    </div>
  );
}

function Pagination({
  data,
  pages,
  onPage
}: {
  data: UserList;
  pages: number;
  onPage: (page: number) => void;
}) {
  const { page, total } = data;
  return (
    <nav
      aria-label="用户分页"
      className="flex flex-wrap items-center justify-between gap-2 text-sm tabular-nums sm:px-4"
    >
      <span className="text-muted-foreground">共 {total} 位用户</span>
      <div className="flex items-center gap-2">
        <span className="mr-2 font-medium">
          {page} / {pages}
        </span>
        <Button
          type="button"
          size="icon-sm"
          variant="outline"
          aria-label="上一页"
          disabled={page <= 1}
          onClick={() => onPage(page - 1)}
        >
          <ChevronLeftIcon aria-hidden="true" />
        </Button>
        <Button
          type="button"
          size="icon-sm"
          variant="outline"
          aria-label="下一页"
          disabled={page >= pages}
          onClick={() => onPage(page + 1)}
        >
          <ChevronRightIcon aria-hidden="true" />
        </Button>
      </div>
    </nav>
  );
}
