import { useRouter } from "@tanstack/react-router";
import { RefreshCwIcon, WifiOffIcon } from "lucide-react";
import { MainLayout } from "@/app/layout/main-layout";
import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";

export function SessionError() {
  const router = useRouter();

  return (
    <MainLayout>
      <Card>
        <CardHeader role="alert" className="text-center">
          <WifiOffIcon aria-hidden="true" className="mx-auto text-muted-foreground" />
          <CardTitle>
            <h1 className="text-xl">连接失败</h1>
          </CardTitle>
          <CardDescription>无法确认登录状态，请稍后重试。</CardDescription>
        </CardHeader>
        <CardFooter className="justify-center">
          <Button onClick={() => void router.invalidate()}>
            <RefreshCwIcon data-icon="inline-start" aria-hidden="true" />
            重试
          </Button>
        </CardFooter>
      </Card>
    </MainLayout>
  );
}
