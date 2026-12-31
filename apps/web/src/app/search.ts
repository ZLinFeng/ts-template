import { stringifySearchWith } from "@tanstack/react-router";

// 类型转换留给各路由校验，避免把用户名 true、1e3 或长数字当成 JSON。
export function parseSearch(raw: string) {
  const search: Record<string, string | string[]> = Object.create(null);
  for (const [key, value] of new URLSearchParams(raw)) {
    const previous = search[key];
    if (Array.isArray(previous)) previous.push(value);
    else search[key] = previous === undefined ? value : [previous, value];
  }
  return search;
}

const stringifySingleValues = stringifySearchWith(JSON.stringify);

export function stringifySearch(search: Record<string, unknown>) {
  if (!Object.values(search).some(Array.isArray)) return stringifySingleValues(search);

  // 未找到页保留同名参数，登录和 Users 的校验器只接受单值。
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(search)) {
    if (value === undefined) continue;
    for (const item of Array.isArray(value) ? value : [value]) params.append(key, String(item));
  }
  return params.size ? `?${params}` : "";
}
