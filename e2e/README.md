# E2E 测试

## 本地登录、导航与用户查询

在仓库根目录执行以下命令。首次运行时需要安装 Chromium。

```sh
pnpm exec playwright install chromium
pnpm test:e2e
```

默认用一个 Playwright worker 运行 Chromium。Vite 在 `http://127.0.0.1:5273` 将 `/api` 代理到本机 API 的 `3100` 端口。可用 `E2E_WEB_PORT` 和 `E2E_API_PORT` 更换端口。测试不会复用已启动的服务。需要使用本机 Chrome 时运行 `E2E_BROWSER_CHANNEL=chrome pnpm test:e2e`。

每轮为初始化命令与 API 创建一个独立的临时 SQLite 文件。测试通过标准输入向 `init-admin` 传递随机密码，指定本轮 Web 来源并隔离外部 API 配置。首位管理员初始化完成后，测试夹具仅在临时库写入 21 个 `qa_` 演示账号和一条干扰记录。真实重启 API 时沿用同一文件，结束后关闭进程并移除本轮临时目录。请勿将本地用例指向已有账号库。

- 登录页在 1440 × 900 和 390 × 844 两种视口下验证品牌、输入框、键盘焦点与布局。
- 登录流程验证未登录访问、空值拦截、错误和正确密码、刷新与重启后恢复身份、退出后后退和旧会话重放。检查 Cookie 属性、响应、URL、浏览器存储与日志。
- 检查 Sidebar-07 的团队切换、Platform 分组、项目菜单、图标折叠和账户菜单。在桌面和手机上用键盘操作 Auth 与 Users，检查选中项、面包屑、历史、抽屉和焦点恢复。匿名和已登录两种状态均检查旧任务地址和未知地址的直达、刷新及返回。
- 直达带查询参数的 Users 后登录，核对筛选、搜索、空结果、20 + 1 分页、详情、刷新和退出后后退。退出后直接请求原列表和详情都必须返回 401。
- 默认在 `test-results/` 下按用例保留空白登录页、首页、Users 列表、手机抽屉、详情和未找到页 PNG。当前账号和详情身份字段会被遮挡或裁出画面，列表仅展示虚构数据。可用 `pnpm test:e2e --output=<新目录>` 指定独立的输出位置。
- 默认只使用列表报告，关闭 trace、自动截图、视频和失败时的整页快照。启用录制或调试日志时，共用的登录夹具会在输入凭据前报错。交互模式可用 `pnpm test:e2e:ui` 查看空白登录页用例，完整验证请使用普通命令。

## 远程只读健康检查

```sh
E2E_ALLOW_REMOTE=1 E2E_BASE_URL=https://dev.example.com pnpm test:e2e
```

`E2E_BASE_URL` 和 `E2E_API_URL` 均留空时为本地模式。指定任意一个来源都须显式设置 `E2E_ALLOW_REMOTE=1`，此时只运行 `remote.spec.ts`，匿名发送一次 `GET /api/health`。可单独指定 `E2E_API_URL`，两者都填时优先使用该 API 来源。地址应仅包含 HTTP(S) 协议、主机和可选端口。

远程模式不启动 Vite、API 或浏览器，不初始化账号，不登录，不执行写操作，也不跟随重定向。所有模式都拒绝通过 `E2E_STORAGE_STATE` 加载外部登录态。
