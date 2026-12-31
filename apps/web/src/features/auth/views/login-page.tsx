import { ApiError, createApiClient, LoginSchema } from "@best-ts/shared";
import { CircleAlertIcon } from "lucide-react";
import { useState, type FormEvent } from "react";
import { MainLayout } from "@/app/layout/main-layout";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";

const api = createApiClient(window.location.origin);

function fieldError(label: string, value: string, maxLength?: number) {
  if (!value) return `请输入${label}`;
  if (maxLength && Array.from(value).length > maxLength) return `${label}最多 ${maxLength} 个字符`;
  return "";
}

function loginError(error: unknown) {
  if (error instanceof ApiError) {
    if (error.status === 401) return "用户名或密码错误";
    if (error.status === 403) return "登录请求受限，请检查访问地址";
    if (error.status === 429) {
      return error.retryAfter
        ? `尝试次数过多，请在 ${error.retryAfter} 秒后重试`
        : "尝试次数过多，请稍后重试";
    }
  }
  return "登录服务暂时不可用，请稍后重试";
}

export function LoginPage({ onSuccess }: { onSuccess: () => Promise<void> }) {
  const [usernameError, setUsernameError] = useState("");
  const [passwordError, setPasswordError] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    setError("");
    const form = event.currentTarget;
    const data = new FormData(form);
    const username = String(data.get("username") ?? "").trim();
    const password = String(data.get("password") ?? "");
    const invalidUsername = fieldError(
      "用户名",
      username,
      LoginSchema.properties.username.maxLength
    );
    const invalidPassword = fieldError("密码", password, LoginSchema.properties.password.maxLength);
    setUsernameError(invalidUsername);
    setPasswordError(invalidPassword);
    if (invalidUsername || invalidPassword) {
      form.querySelector<HTMLInputElement>(invalidUsername ? "#username" : "#password")?.focus();
      return;
    }
    setPending(true);
    try {
      await api.login({ username, password });
      await onSuccess();
    } catch (error) {
      setError(loginError(error));
    } finally {
      setPending(false);
    }
  }

  return (
    <MainLayout>
      <Card>
        <CardHeader className="text-center">
          <CardTitle>
            <h1 className="text-xl">登录</h1>
          </CardTitle>
          <CardDescription>欢迎回来，请使用管理员账号登录</CardDescription>
        </CardHeader>
        <CardContent>
          <form method="post" noValidate onSubmit={submit}>
            <FieldGroup>
              <Field data-invalid={!!usernameError} data-disabled={pending}>
                <FieldLabel htmlFor="username">用户名</FieldLabel>
                <Input
                  id="username"
                  name="username"
                  type="text"
                  placeholder="请输入用户名"
                  autoComplete="username"
                  autoCapitalize="none"
                  spellCheck={false}
                  disabled={pending}
                  required
                  aria-invalid={!!usernameError}
                  aria-describedby={usernameError ? "username-error" : undefined}
                  onChange={() => setUsernameError("")}
                />
                <FieldError id="username-error">{usernameError}</FieldError>
              </Field>
              <Field data-invalid={!!passwordError} data-disabled={pending}>
                <FieldLabel htmlFor="password">密码</FieldLabel>
                <Input
                  id="password"
                  name="password"
                  type="password"
                  placeholder="请输入密码"
                  autoComplete="current-password"
                  disabled={pending}
                  required
                  aria-invalid={!!passwordError}
                  aria-describedby={passwordError ? "password-error" : undefined}
                  onChange={() => setPasswordError("")}
                />
                <FieldError id="password-error">{passwordError}</FieldError>
              </Field>
              {error && (
                <Alert variant="destructive">
                  <CircleAlertIcon aria-hidden="true" />
                  <AlertDescription>{error}</AlertDescription>
                </Alert>
              )}
              <Field>
                <Button type="submit" disabled={pending} aria-busy={pending}>
                  {pending && <Spinner data-icon="inline-start" aria-hidden="true" />}
                  登录
                </Button>
              </Field>
            </FieldGroup>
          </form>
        </CardContent>
      </Card>
    </MainLayout>
  );
}
