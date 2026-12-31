import { Link } from "@tanstack/react-router";
import { ArrowLeftIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { PROJECT_NAME } from "./brand";
import { MainLayout } from "./layout/main-layout";

export function NotFoundPage() {
  return (
    <MainLayout>
      <title>{`页面不存在 · ${PROJECT_NAME}`}</title>
      <Card>
        <CardHeader className="text-center">
          <p className="text-sm text-muted-foreground">404</p>
          <CardTitle>
            <h1 className="text-xl">页面不存在</h1>
          </CardTitle>
          <CardDescription>请检查网址，或从首页重新进入。</CardDescription>
        </CardHeader>
        <CardFooter className="justify-center">
          <Button asChild>
            <Link to="/">
              <ArrowLeftIcon data-icon="inline-start" aria-hidden="true" />
              返回首页
            </Link>
          </Button>
        </CardFooter>
      </Card>
    </MainLayout>
  );
}
