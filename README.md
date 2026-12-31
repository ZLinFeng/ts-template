# Best TS Template

<!-- template:start -->

## 从模板创建项目

这是可运行、可测试的 TypeScript workspace 模板。仓库里的 `best-ts` 是模板默认身份；创建新项目时用一次性脚本替换成目标身份，而不是把项目名做成运行期环境变量。

```sh
git clone --depth 1 https://github.com/ZLinFeng/ts-template.git my-app
cd my-app
rm -rf .git
node scripts/init-template.mjs --name my-app --scope @my-scope --display-name "My App"
rm scripts/init-template.mjs   # 可选，改名后可删除初始化脚本
pnpm install --no-frozen-lockfile   # 重新生成 pnpm-lock.yaml（CI 默认 frozen）
pnpm check
pnpm build
```

脚本会先校验 `--name` 和 `--scope`，再按“先长后短”的顺序替换文件内容，最后检查 `package.json`、`@scope` 包名、Admin bin 名和残留标识。可以先加 `--dry-run` 预览会改哪些文件。

| 参数             | 影响                                                                  |
| ---------------- | --------------------------------------------------------------------- |
| `--name`         | 根包名、镜像名前缀、Compose 项目名、K8s namespace、`<name>-admin` CLI |
| `--scope`        | `@best-ts/api`、`@best-ts/web`、`@best-ts/admin`、`@best-ts/shared`   |
| `--display-name` | README 标题、Web 品牌和页面标题                                       |

改名后必须执行 `pnpm install`，否则 `pnpm-lock.yaml` 里的 import specifier 仍是旧值，Docker 的 `--frozen-lockfile` 会失败。模板仓库自身保持可安装、可运行，方便 `pnpm check` 持续验证模板没有腐烂。

在 [GitHub 模板仓库](https://github.com/ZLinFeng/ts-template) 的 Settings 中勾选 Template repository 后，也可以通过 “Use this template” 创建项目。
<!-- template:end -->

基于 pnpm workspace 的 TypeScript 工程。管理员通过 Web 登录，NestJS + Fastify API 将账号和会话保存在 SQLite 中。Admin CLI 可检查 API 健康状态。

| 目录              | 职责                                                                           |
| ----------------- | ------------------------------------------------------------------------------ |
| `apps/web`        | Vite、React、TanStack Router、shadcn/ui 和 Tailwind CSS                        |
| `apps/api`        | NestJS + Fastify。控制器和存储位于 `src/features/`，配置加载位于 `src/config/` |
| `apps/admin`      | Commander。各功能在自己的 `src/features/` 子目录中注册命令                     |
| `packages/shared` | TypeBox 接口 schema、TypeScript 类型和供 Web、CLI 使用的 HTTP 客户端           |

## 本地开发

使用 Node.js 26+ 和 pnpm 11.20.0。如果使用 nvm，先在项目根目录执行 `nvm use`。

### 首次创建管理员

在项目根目录安装依赖，再用自己的用户名替换示例中的 `admin`。仅首次使用空账号库时执行初始化命令。

```sh
pnpm install
pnpm --filter @best-ts/api run init-admin admin
pnpm dev
```

用户名限 3–32 位英文字母、数字、点、下划线或短横线，登录时不区分大小写。按提示输入 15–128 个字符的密码，不能全为空白，终端会隐藏输入。自动化时通过受保护的标准输入传递一行密码。命令拒绝密码参数和 `:memory:`，已有用户时会失败，不能用于重置密码。

打开 <http://127.0.0.1:5173/>，在登录页输入刚创建的凭据。首页显示当前账号，刷新后会恢复有效会话。打开侧栏底部的账户菜单，选择 **Log out** 可结束当前会话。会话空闲 30 分钟或登录满 8 小时后失效。

初始化命令和 API 须使用同一份数据库配置。本地默认文件是 `apps/api/.data/app.sqlite`。升级旧项目时，先备份原库并检查 `API_DB_PATH` 和 YAML，改用独立的账号库路径，保留旧的 `tasks.sqlite`。生产环境在挂载同一数据卷的 API 镜像内运行 `node apps/api/dist/init-admin.js admin`，默认使用 `/data/app.sqlite`。生产登录和退出需要配置外部 HTTPS 来源，详见下方配置。

### 运行服务

后续启动只需 `pnpm dev`。该命令先并行检查三个应用，全部通过后再启动。Admin 是一次性执行的 CLI，会输出帮助。Web 和 API 会继续监听，Vite 将 `/api` 请求代理到默认的 `127.0.0.1:3000`。也可以单独启动应用，或在 API 运行时检查健康状态。

```sh
pnpm dev:web
pnpm dev:api
pnpm dev:admin --help
pnpm admin health
```

Web 使用同源的 `POST /api/auth/login`、`GET /api/auth/me` 和 `POST /api/auth/logout`。API 通过 HttpOnly Cookie 识别会话。`GET /api/health` 无需登录。

API 在 `apps/api/src/app.ts` 中注册 NestJS 控制器和提供者。控制器通过 `@RouteSchema` 复用 `@best-ts/shared` 的 TypeBox schema，由 Fastify 校验请求并序列化响应。开发时 `pnpm dev:api` 使用 `tsx watch` 监听源码变化，生产环境运行 `tsc` 编译后的 JavaScript。

## 配置

API 启动时按以下优先级加载配置：

1. `apps/api/src/config/load.ts` 中的内置默认值；
2. `apps/api/config/config-{env}.yaml`；
3. `API_*` 环境变量。

`env` 依次取 `API_ENV`、`NODE_ENV`、`development`，统一转为小写；非法环境名（例如包含 `../`）会在读取文件前被拒绝。默认环境文件不存在时回退默认值 + 环境变量；通过 `API_CONFIG_FILE` 显式指定的文件不存在时启动失败。

```yaml
# apps/api/config/config-development.yaml
server:
  host: 127.0.0.1
  port: 3000
database:
  path: .data/app.sqlite
logger:
  enabled: true
  level: info
```

环境文件可以只写需要覆盖的 section 或字段：

```yaml
server:
  port: 3100
logger:
  level: debug
```

`database.path` 的相对路径按 `apps/api` 解析，`:memory:` 原样保留。YAML 字符串支持 `${VAR}` 和 `${VAR:-default}` 环境变量插值，例如：

```yaml
database:
  path: ${DATABASE_PATH:-.data/app.sqlite}
```

引用未定义且没有默认值的变量会导致启动失败；`$${VAR}` 会输出字面量 `${VAR}`，不进行插值。插值结果仍是字符串，数值/布尔字段（如 `server.port`、`logger.enabled`）不要使用插值，端口请用 `API_PORT` 覆盖。出于安全考虑，不支持执行任意 JS 的 YAML tag（例如 `!!js/process.env`）。

配置加载后会冻结，控制器和提供者可以通过 `@Inject(APP_CONFIG)` 获取只读的 `AppConfig`。API 不提供 HTTP 配置接口。配置文件中不要存放密钥，敏感值用环境变量覆盖。

| 配置                     | 用途                                                                                   |
| ------------------------ | -------------------------------------------------------------------------------------- |
| `API_PORT`               | API 端口，覆盖 YAML 的 `server.port`。修改时需同时用于 `pnpm dev` 和 `pnpm admin`      |
| `API_HOST`               | API 监听地址，覆盖 YAML 的 `server.host`，默认 `127.0.0.1`                             |
| `API_DB_PATH`            | SQLite 文件路径，覆盖 YAML 的 `database.path`                                          |
| `API_WEB_ORIGIN`         | 浏览器访问 Web 的完整来源，覆盖 `security.webOrigin`，例如 `https://admin.example.org` |
| `API_TRUSTED_PROXIES`    | 允许转发客户端地址的代理 IP 或 CIDR，逗号分隔，默认不信任任何代理                      |
| `API_ENV`                | 选择 `config-{env}.yaml`，优先于 `NODE_ENV`，默认 `development`                        |
| `API_CONFIG_DIR`         | 配置目录，默认 `apps/api/config`                                                       |
| `API_CONFIG_FILE`        | 指定配置文件，优先于目录；文件缺失时启动失败                                           |
| `API_URL` 或 `--api-url` | 指定 CLI 访问的 API 地址，命令行参数优先                                               |

开发和测试默认只接受 `http://127.0.0.1:5173` 的写请求。改用其他地址或端口时，将 `API_WEB_ORIGIN` 设为浏览器实际使用的来源，不带路径或末尾的斜杠。生产环境请通过 HTTPS 提供 Web 和同源 `/api`，并显式配置 HTTPS 来源。未配置时健康检查仍可用，写请求会被拒绝。

根目录提供 [.env.example](.env.example) 作为变量清单。应用不会自动加载 `.env`，请通过 shell、Docker 或 Kubernetes 注入；其中只放非敏感默认值，密钥不要写进仓库。

> API 从 YAML 读取 `server.port`/`server.host`；Web 的 Vite 代理和 Admin CLI 仍读取 `API_PORT`。如果在 YAML 中修改端口，需同时给它们设置相同的 `API_PORT`。

## 按功能组织代码（Feature First）

各应用把同一功能的业务代码放在 `src/features/<feature>/` 下。Web 的页面、业务组件和 Hooks 放在各自的功能目录中，API 的路由和 Admin 的命令也按功能归档。

### Web 文件路由与菜单

侧栏使用 shadcn/ui 的 [Sidebar-07](https://ui.shadcn.com/blocks/sidebar#sidebar-07)。顶部的团队切换器、Platform 和 Projects 保留官网示例。切换团队只改变当前界面的选择，不影响账号权限或数据。新增团队、项目操作、订阅和通知等示例菜单尚未连接业务接口。

Sidebar-07 的五个组件使用 `lucide-react-sidebar`，这是 [shadcn 官网所用 Lucide 版本](https://github.com/shadcn-ui/ui/blob/main/apps/v4/package.json) 的 npm 别名。这样可以保留原版图标的轮廓。业务页面和自有导航分组继续使用 `lucide-react`。

登录后，可从首页 `/` 的「用户管理」直接查看全部、已启用或已停用的用户。也可以在侧栏项目名下展开 **Auth**，选择 **Users** 进入 `/auth/users`。Auth 只控制展开和收起，不会改变地址或新增历史记录。点击项目名、「首页」或账户菜单里的 **Account** 可返回首页。

桌面端可通过页头左侧按钮将侧栏收起为图标，切换页面时保留折叠状态。点击 Auth 图标会展开侧栏和子菜单。手机上点「打开导航」可展开抽屉，选择页面后自动关闭。

Users 当前为只读页面。所有已登录的管理员都可以搜索用户名、按启用状态筛选、翻页和查看详情。例如，`/auth/users?q=demo&enabled=true&page=2&pageSize=10` 查询用户名包含 `demo` 的启用账号，按每页 10 条显示第 2 页。

- `q` 按用户名做不区分大小写的子串匹配，`_` 按字面匹配。
- `enabled=true` 只看启用账号，`enabled=false` 只看停用账号，省略时查看全部状态。
- `page` 从 1 开始，`pageSize` 默认为 20，允许 1–100。修改搜索词或状态后回到第 1 页。

「刷新」按当前条件重新加载列表。「重置」会清除用户名和状态筛选，回到第一页并保留每页条数。浏览器刷新、后退和前进会恢复地址中的有效筛选及分页参数。未登录直接打开 Users 时，先进入无侧栏的 `/login`，登录后返回原查询。登录回跳只接受首页和 Users，其他目标回到首页。已登录时打开 `/login` 也会回到首页。

直接打开或刷新 `/missing/page` 等未知地址时，页面保留原地址并显示「页面不存在」。点击「返回首页」后，已登录者进入首页，未登录者进入登录页。

`apps/web/src/main.tsx` 通过 `app/router.ts` 创建 TanStack Router。`routes/__root.tsx` 提供路由出口和未找到页面，`routes/$.tsx` 捕获未知路径。`routes/login.tsx` 对应公开的登录页。`routes/_app.tsx` 是不占用 URL 路径的布局，进入前先向 API 确认会话。子路由 `_app.index.tsx` 和 `_app.auth.users.tsx` 分别对应首页和 Users。页面标题和品牌共用 `app/project-name.txt` 中的项目显示名。

添加或删除页面时，运行 `pnpm dev:web`，在 `apps/web/src/routes/` 下增删路由文件，Vite 插件会自动更新 `apps/web/src/routeTree.gen.ts`。需要登录的页面使用 `_app.` 前缀。路由文件负责标题、守卫和页面入口，业务组件放在 `features/`。站内导航使用类型化的 `Link`，例如 `<Link to="/">首页</Link>`。

将路由文件和生成树一起提交，勿手动修改生成树。首次检出后可直接运行 `pnpm check`、`pnpm test:web` 和 `pnpm build`。TypeScript 会检查链接目标，主 CI 在构建后运行 `git diff --exit-code -- apps/web/src/routeTree.gen.ts` 检查生成结果。

新增功能时，在 `features/<feature>/` 下按需创建 `views/`、`components/` 和 `hooks/`。通用 shadcn/ui 组件放在 `apps/web/src/components/ui/`，可以用以下命令添加。

```sh
pnpm --filter @best-ts/web exec shadcn add card
```

## 测试

测试分为三层，均不需要预先启动 `pnpm dev`：

| 命令               | 范围                | 说明                                                                                |
| ------------------ | ------------------- | ----------------------------------------------------------------------------------- |
| `pnpm test`        | API + Web 单元/集成 | API 用 `app.inject` + SQLite 内存库或临时文件；Web 用 jsdom + Testing Library + MSW |
| `pnpm test:api`    | 仅 API              | 对应 Vitest project `api`                                                           |
| `pnpm test:web`    | 仅 Web              | 对应 Vitest project `web`                                                           |
| `pnpm test:watch`  | 同上，监听模式      | 开发时使用                                                                          |
| `pnpm test:cov`    | 同上 + 覆盖率       | 阈值按目录设置（`apps/api/src/features/**`、`apps/web/src/features/**`）            |
| `pnpm test:e2e`    | Playwright E2E      | 自动启动 API 与 Vite，管理员初始化和 API 共用临时 SQLite 文件                       |
| `pnpm test:e2e:ui` | Playwright 交互模式 | 本地调试                                                                            |
| `pnpm check`       | 全量门禁            | `format:check` + `lint` + `typecheck` + `test`                                      |

测试与源码分离。API 和 Web 的功能测试放在各自的 `test/features/<feature>/` 下，Web 测试沿用源码的子目录，例如 `apps/web/test/features/auth/views/login-page.test.tsx`。E2E 位于根目录 `e2e/`。

本地 `pnpm test:e2e` 使用独立的临时账号库。远程模式只匿名请求 `GET /api/health`，不初始化账号或执行登录。指定 `E2E_BASE_URL` 或 `E2E_API_URL` 均须显式开启 `E2E_ALLOW_REMOTE=1`。详见 [E2E 说明](e2e/README.md)。

```sh
pnpm test:e2e
E2E_ALLOW_REMOTE=1 E2E_BASE_URL=https://dev.example.com pnpm test:e2e
```

首次运行前安装浏览器：`pnpm exec playwright install chromium`。网络受限时可复用本机 Chrome：`E2E_BROWSER_CHANNEL=chrome pnpm test:e2e`。

也可以用 Makefile 入口（`E2E_*` 变量支持环境变量或命令行变量透传）：

| Make 目标                                                   | 等价命令                                            | 说明                   |
| ----------------------------------------------------------- | --------------------------------------------------- | ---------------------- |
| `make test`                                                 | `pnpm test`                                         | API + Web 单测/集成    |
| `make test-api` / `make test-web`                           | `pnpm test:api` / `pnpm test:web`                   | 只跑单个项目           |
| `make test-cov`                                             | `pnpm test:cov`                                     | 覆盖率汇总 + lcov/HTML |
| `make coverage-open`                                        | 打开 `coverage/index.html`                          | 查看覆盖率报告         |
| `make check`                                                | `pnpm check`                                        | 全量门禁               |
| `make test-e2e`                                             | `pnpm test:e2e`                                     | 本地 SQLite E2E        |
| `make test-e2e-ui`                                          | `pnpm test:e2e:ui`                                  | E2E 交互调试           |
| `make test-e2e-remote E2E_BASE_URL=https://dev.example.com` | `E2E_ALLOW_REMOTE=1 E2E_BASE_URL=... pnpm test:e2e` | 研发/联调环境 E2E      |

例如网络受限时复用本机 Chrome：`make test-e2e E2E_BROWSER_CHANNEL=chrome`。远程 API 使用不同来源时可以指定 `E2E_API_URL`。

## 格式化与代码检查

在项目根目录运行以下命令。

| 命令                | 用途                                 |
| ------------------- | ------------------------------------ |
| `pnpm format`       | 用 Prettier 格式化文件并写回         |
| `pnpm format:check` | 检查格式，适合用于 CI                |
| `pnpm lint`         | 用 Oxlint 检查各应用和共享包         |
| `pnpm typecheck`    | 检查各应用和共享包的 TypeScript 类型 |

Prettier 默认使用根目录的 `.prettierrc.json`。需要覆盖时，可以在对应包内通过 `prettier.config.mjs` 导入根配置并覆盖选项。

Oxlint 的公共规则位于根目录的 `.oxlintrc.json`。三个应用通过 `extends` 继承根规则，并按运行环境增加约束。

| 应用配置                      | 规则                                                        |
| ----------------------------- | ----------------------------------------------------------- |
| `apps/web/src/.oxlintrc.json` | 检查 React Hooks 和 JSX 可访问性                            |
| `apps/api/.oxlintrc.json`     | 使用 Fastify logger 记录日志，避免直接调用 `process.exit()` |
| `apps/admin/.oxlintrc.json`   | 允许用 `console` 输出 CLI 结果，使用 ESM 导入               |

`packages/shared` 直接使用根配置。根目录的 `pnpm lint` 会自动发现各应用的配置。

各应用的 `dev`、`build` 和 Admin 的 `build:bin`、`build:bin:all` 会先运行 `check:fix`。Oxlint 应用安全修复，Prettier 写回格式，两者只处理当前 app 的文件。任一工具失败（包括未修复的 lint 警告），该应用的启动或构建会报错停止。

## 类型检查与构建

```sh
pnpm typecheck
pnpm build
pnpm build:web
pnpm build:api
pnpm build:admin
```

`pnpm build` 构建所有 workspace 模块。单独构建某个 app 时，根目录的 `build:<app>` 会先构建它的 workspace 依赖。各模块的产物位于各自的 `dist/` 目录。构建后可从根目录运行 API 和 CLI。

```sh
pnpm --filter @best-ts/api start
pnpm --filter @best-ts/admin start health
```

### Admin 可执行文件

使用 Node.js 26+，在根目录安装依赖后即可直接构建，无需预先构建 shared。tsdown 通过 Node.js SEA 将 CLI、依赖和运行时打包为单个可执行文件。目标机器无需安装 Node.js。CLI 通过 `--api-url` 或 `API_URL` 连接 API。

只构建当前系统和 CPU 架构时，产物为 `apps/admin/dist/best-ts-admin`（Windows 下为 `best-ts-admin.exe`）。

```sh
pnpm build:admin:bin
./apps/admin/dist/best-ts-admin --help
```

一次构建 macOS、Linux 和 Windows 的 x64、ARM64 版本，运行以下命令。

```sh
pnpm build:admin:bin:all
```

六个文件位于 `apps/admin/dist/bin/`。文件名由 `best-ts-admin` 加下表中的后缀组成，按目标系统和架构选择一个分发。

| 系统           | x64            | ARM64            |
| -------------- | -------------- | ---------------- |
| macOS          | `-darwin-x64`  | `-darwin-arm64`  |
| Linux（glibc） | `-linux-x64`   | `-linux-arm64`   |
| Windows        | `-win-x64.exe` | `-win-arm64.exe` |

首次交叉编译会从 `nodejs.org` 下载与构建机 Node.js 版本一致的各平台运行时，校验后缓存。macOS 和 Linux 构建机需提供 `tar` 和 `unzip`。

- Linux 版本使用 glibc，依赖 `libstdc++.so.6` 和 `libatomic.so.1`。精简版 Debian 或 Ubuntu 缺少这些库时可安装 `libstdc++6` 和 `libatomic1`。
- 在其他系统上生成的 macOS 文件需要在 Mac 上签名后再运行，例如 `codesign --force --sign - ./apps/admin/dist/bin/best-ts-admin-darwin-arm64`。

## 容器部署

从根目录运行 `make docker-build` 构建 API 和 Web 镜像，或运行 `make compose-up` 构建并启动两个容器。Makefile 也提供开发、测试、应用打包和 Admin 二进制构建入口。Docker Compose、Kubernetes 和镜像配置见 [部署说明](deploy/README.md)。
