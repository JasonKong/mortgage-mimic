# mortgage-mimic

学习用项目：用 TypeScript 全栈（Next.js + NestJS + PostgreSQL + Prisma）模拟一个抵押贷款经纪平台。

- 所有数据均为虚构，不涉及真实客户或放款机构。
- **Node 工具链全部在 Docker 内运行**（Node 22），本机 Node 版本无关。
- 分阶段推进，每阶段一份报告：见 [`docs/reports/`](docs/reports/)。

## 技术栈

| 层 | 技术 |
|---|---|
| 前端 | Next.js 16（App Router）+ React 19 |
| 后端 | NestJS 12 |
| 数据库 | PostgreSQL 17 + Prisma 7（driver adapter: pg） |
| 校验 | zod 4（`packages/shared`，前后端共用） |
| 认证 | 自建 JWT（scrypt 密码哈希）+ Next.js 代理（httpOnly cookie） |
| 对象存储 | S3 兼容（本地用 adobe/s3mock），预签名 URL 直传 |
| 计算 | `packages/calc`：decimal.js，月供/摊还/LVR/DTI/还款能力/规则引擎（前后端共用） |
| 外部集成 | KYC / 放款机构 / 电子签名的接口 + 适配器，独立的模拟服务（`providers`，控制接口 http://localhost:4010/_control），HMAC 签名回调 |
| 异步任务 | Redis + BullMQ，独立 worker 进程；开发邮箱 Mailpit（http://localhost:8026） |
| 语言 | TypeScript 6 |
| 包管理 | pnpm 10 workspace |

## 目录

```
apps/api        NestJS 后端（Prisma schema 与 migrations 在 apps/api/prisma）
apps/web        Next.js 前端
packages/shared 前后端共享：zod schema、枚举、金额工具、响应类型
docker/         Node 22 工具链镜像
compose.yaml    db / s3 / api / web / tools
scripts/        smoke.sh 端到端冒烟脚本
Makefile        日常命令入口
```

## 快速开始

前置：只需要 Docker。

```bash
make build      # 构建 Node 22 镜像（首次）
make install    # 在容器里安装依赖（首次，或依赖变更后）
make up         # 启动 db + api + web
make seed       # 应用 migration 并写入开发种子数据（首次；可重复执行）
```

- 前端：http://localhost:3000
- 后端：http://localhost:3001 （健康检查 `/health`，资源 `/clients`）
- 对象存储：http://localhost:9090（S3Mock，浏览器预签名直传用）
- 数据库：宿主机 `localhost:5433`（用户/密码/库名均为 `mimic`）。用 5433 是因为宿主机 5432 常被占用。

## 常用命令

| 命令 | 作用 |
|---|---|
| `make up` / `make down` | 启动 / 停止（数据保留） |
| `make logs` | 跟踪 api 与 web 日志 |
| `make pnpm ARGS="add zod --filter api"` | 在容器里执行 pnpm |
| `make sh` | 进入工具容器 shell |
| `make psql` | 进入数据库 |
| `make seed` | `prisma migrate deploy` + 种子数据（可重复执行，会重置 Alice 的档案与申请） |
| `make migrate` | 开发环境 `prisma migrate dev`（需要交互终端，见下方说明） |
| `make test` | 单元测试（shared + calc + api） |
| `make smoke` | 重置种子后跑端到端冒烟（约 340 项断言，含 worker 异步结果与一次约 65 秒的提醒去重等待，需先 `make up`） |
| `make e2e` | Playwright 浏览器测试（首次会构建带 chromium 的镜像，需先 `make up`） |
| `make shared` | 改了 `packages/shared` 后重建并重启 api/web |
| `make clean` | 删除所有容器与卷（**数据会丢**） |

## 开发账号

密码均为 `Passw0rd!demo`（仅限本地开发，来自 `apps/api/prisma/seed.ts`）。

| 账号 | 角色 | 说明 |
|---|---|---|
| admin@mimic.test | 管理员 | 看到全部客户 |
| broker1@mimic.test | 经纪人 | 名下 2 个客户（Alice、Sam） |
| broker2@mimic.test | 经纪人 | 名下 1 个客户（Bob），用来验证数据隔离 |
| sam@mimic.test | 客户 | 只能看到自己的档案，只读（可上传文档） |

第二家经纪公司（用于验证租户隔离）：`admin@rival.test`、`broker@rival.test`，密码相同。`admin@mimic.test` 同时是平台管理员（可改共享的产品目录、触发数据清理）。

## 多租户与安全

- 一个租户 = 一家经纪公司。业务表带 `tenantId`，由 Postgres **行级安全**强制隔离；应用用非 owner 账号 `mimic_app` 连接，启动时自检。
- 迁移和 seed 用 `MIGRATION_DATABASE_URL`（owner），应用用 `DATABASE_URL`（`mimic_app`）。
- 税号用 AES-256-GCM 加密存储，查看记审计。
- 日志是每行一个 JSON，带 `requestId` / `tenantId` / `traceId`；`OTEL_TRACES=console` 可打印 span。
- CI：`.github/workflows/ci.yml`。

## 架构要点

```
浏览器 ──/api/*──▶ Next.js（读 httpOnly cookie，加 Authorization）──▶ NestJS ──▶ PostgreSQL
   │                                                                      └─▶ 预签名 URL
   └──────────────── 文件直传 PUT ────────────────▶ 对象存储（S3 兼容）◀──────┘
```

- 浏览器永远拿不到 JWT，也不直接访问 NestJS（因此 NestJS 没有开 CORS）。
- 数据级权限只在一处实现：`apps/api/src/common/access.ts` 的 `clientScope()`；越权访问一律返回 404。
- 金额一律是「整数分」；校验规则只写在 `packages/shared`。

## API

除 `/health`、`/auth/login`、`/auth/register` 外都需要 `Authorization: Bearer <jwt>`。

| 资源 | 路径 | 角色限制 |
|---|---|---|
| 认证 | `POST /auth/login` `POST /auth/register`(仅得 BROKER) `GET /auth/me` | — |
| 客户 | `/clients` `/clients/:id`（增删改查） | 写：ADMIN/BROKER |
| 档案 | `/clients/:id/profile` · `/clients/:id/profile/{household,incomes,assets,liabilities}[/:itemId]` | 写：ADMIN/BROKER |
| 申请 | `/clients/:id/applications` · `/applications/:id` · `POST /applications/:id/submit` | 写：ADMIN/BROKER |
| 产品 | `GET /products` · `PATCH /products/:id`(仅 ADMIN) · `GET /applications/:id/product-matches` · `GET /clients/:id/capacity?rateBps=` | ADMIN/BROKER |
| 外部办理 | `POST /clients/:id/kyc` · `POST /applications/:id/lender-submission` · `POST /applications/:id/esign` · `GET .../integrations` | ADMIN/BROKER |
| 回调 | `POST /webhooks/{kyc,lender,esign}` | HMAC 签名 |
| 报表 | `GET /reports` | 本人 / ADMIN 看本公司 |
| 税号 | `GET` `PUT /clients/:id/tax-number` | ADMIN/BROKER |
| 数据清理 | `POST /admin/retention` | 平台管理员 |
| 佣金 | `GET /commissions` · `POST /commissions/:id/pay` | 本人 / 付款仅 ADMIN |
| 状态流转 | `GET /applications?status=&q=`（看板）· `POST /applications/:id/transition` | 写：ADMIN/BROKER |
| 审计 | `GET /applications/:id/history` · `GET /clients/:id/audit` | ADMIN/BROKER |
| 备注/待办 | `/clients/:id/notes` · `/clients/:id/tasks` · `GET /tasks` · `PATCH/DELETE /tasks/:id` | ADMIN/BROKER |
| 通知 | `GET /notifications` · `/notifications/unread-count` · `POST /notifications/:id/read` · `/notifications/read-all` | 本人 |
| 邀请 | `POST /clients/:id/invite`（经纪人）· `POST /auth/accept-invite`（公开，经 Next 专用路由写 cookie） | — |
| 文档 | `POST /clients/:id/documents`(登记并取上传 URL) → 直传 → `POST /documents/:id/complete` · `GET /documents/:id/download-url` | 删除：ADMIN/BROKER |

状态码约定：校验失败 400、未登录 401、角色不够 403、不存在或无权访问 404、邮箱重复/状态冲突 409、上传与声明不符 422。

## 注意

- 修改 `tsconfig.json` 等配置后，watch 模式不会自动重载，需要 `docker compose restart api`（或 web）。
- `prisma migrate dev` 遇到需要确认的警告时要求交互终端；没有终端时用 `prisma migrate diff ... --script` 生成 SQL 放进 `prisma/migrations/`，再 `make seed`（内含 `migrate deploy`）。
- 本地对象存储 S3Mock 不校验预签名签名，所以文件大小/类型在「确认上传」时由 api 核对，而不是靠签名约束。
- 改了 `packages/shared` 后要 `make shared`（它是编译到 `dist/` 再被引用的）。
- `prisma` CLI 必须与 `@prisma/client` 同为 7.x。未加版本约束时 `pnpm add -D prisma` 会装到 8.x 预发布版，命令体系完全不同。
