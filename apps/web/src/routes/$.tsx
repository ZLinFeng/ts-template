import { createFileRoute, notFound, rootRouteId } from "@tanstack/react-router";

export const Route = createFileRoute("/$")({
  // 未命中的地址也会经过严格的查询参数校验，保留原查询供用户检查网址。
  validateSearch: (search) => search,
  beforeLoad: () => {
    throw notFound({ routeId: rootRouteId });
  }
});
