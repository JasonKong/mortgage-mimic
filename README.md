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
| 语言 | TypeScript 6 |
| 包管理 | pnpm 10 workspace |

## 目录

```
apps/api        NestJS 后端（Prisma schema 与 migrations 在 apps/api/prisma）
apps/web        Next.js 前端
packages/shared 前后端共享代码（阶段 1 起使用）
docker/         Node 22 工具链镜像
compose.yaml    db / api / web / tools
Makefile        日常命令入口
```

## 快速开始

前置：只需要 Docker。

```bash
make build      # 构建 Node 22 镜像（首次）
make install    # 在容器里安装依赖（首次，或依赖变更后）
make up         # 启动 db + api + web
make migrate    # 应用数据库 migration（首次，或 schema 变更后）
```

- 前端：http://localhost:3000
- 后端：http://localhost:3001 （健康检查 `/health`，资源 `/clients`）
- 数据库：宿主机 `localhost:5433`（用户/密码/库名均为 `mimic`）。用 5433 是因为宿主机 5432 常被占用。

## 常用命令

| 命令 | 作用 |
|---|---|
| `make up` / `make down` | 启动 / 停止（数据保留） |
| `make logs` | 跟踪 api 与 web 日志 |
| `make pnpm ARGS="add zod --filter api"` | 在容器里执行 pnpm |
| `make sh` | 进入工具容器 shell |
| `make psql` | 进入数据库 |
| `make migrate` | 开发环境 migration（`prisma migrate dev`） |
| `make clean` | 删除所有容器与卷（**数据会丢**） |

## API（阶段 0）

| 方法 | 路径 | 说明 |
|---|---|---|
| POST | `/clients` | 新增客户；邮箱重复返回 409 |
| GET | `/clients` | 客户列表 |
| GET | `/clients/:id` | 单个客户；id 非 UUID 返回 400，不存在返回 404 |
| PATCH | `/clients/:id` | 部分更新 |
| DELETE | `/clients/:id` | 删除，返回 204 |

## 注意

- 修改 `tsconfig.json` 等配置后，watch 模式不会自动重载，需要 `docker compose restart api`（或 web）。
- `prisma` CLI 必须与 `@prisma/client` 同为 7.x。未加版本约束时 `pnpm add -D prisma` 会装到 8.x 预发布版，命令体系完全不同。
