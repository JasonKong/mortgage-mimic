# 阶段 0 报告：地基 + 最小 CRUD

状态：**完成**　tag：`phase-0`

## 交付物

- 私有 GitHub 仓库 `JasonKong/mortgage-mimic`。
- Docker 开发环境：`make up` 一条命令启动 PostgreSQL + NestJS + Next.js，所有 Node 命令在 Node 22 容器内执行。
- pnpm workspace：`apps/api`、`apps/web`、`packages/shared`（空壳）。
- 后端：`/health` 与 `Client` 的完整 CRUD（`POST/GET/GET:id/PATCH/DELETE /clients`），DTO 校验，邮箱重复 409，非法 UUID 400，不存在 404。
- 前端：客户列表、新增、行内编辑、删除。
- 数据库：Prisma 7 + 第一次 migration（`clients` 表，邮箱唯一索引）。

## 验收结果

| 验收项 | 结果 |
|---|---|
| `make up` 起全套 | 通过（冷启动验证：`down` 后重新 `up`，约 40 秒内 `/health`、前端、API 全部可用） |
| 浏览器完整增删改查 | 通过（实际在浏览器里验证了新增、重复邮箱报错、编辑、删除） |
| 后端错误路径 | 通过（curl 验证 409 / 400 / 404 / 204，未声明字段被 `whitelist` 剥离） |
| 本机 `node -v` 仍为 16 | 通过（v16.16.0，未改动） |

## 实际版本

Node 22.23（容器内）、pnpm 10.34、TypeScript 6.0、NestJS 12、Next.js 16.5、React 19.3、Prisma 7.10、PostgreSQL 17。
这些版本都比计划写作时的认知新，下面几处偏离都和这个有关。

## 偏离计划与遇到的问题

1. **Prisma CLI 被解析成 8.0 预发布版。** `pnpm add -D prisma` 装到了 `8.0.0-rc.42`，命令体系完全不同（没有 `migrate dev`），而 `@prisma/client` 是 7.10.1，二者不一致。已固定 `prisma@~7.10.1`，并补装 `@prisma/adapter-pg`。
2. **TypeScript 默认解析到 7.0，与 NestJS 工具链不兼容。** 固定为 `^6`。同时 TS 6 的行为变化：
   - 不再自动加载 `@types/*`，必须在 tsconfig 写 `"types": ["node"]`；
   - `baseUrl` 已弃用，直接删除；
   - 必须显式设置 `rootDir`。
3. **`@types/node` 解析到 26，容器是 Node 22。** 固定为 `^22`。
4. **宿主机 5432 端口被占用。** 数据库映射到宿主机 `5433`，容器内部仍是 5432。
5. **Docker 虚拟磁盘写满，`prisma migrate dev` 报 `No space left on device`。**
   - 原因：Docker 里有 148 个镜像和 116 个卷，大部分来自其他项目，虚拟磁盘上限偏小。
   - 处理：经你确认，只删除了“创建时间超过 6 个月且没有被任何容器引用”的 23 个镜像，没有触碰卷和其他项目的镜像。镜像区 37.96GB → 30.35GB，Docker 虚拟磁盘空闲约 6.4GB。
   - **遗留**：空闲空间仍偏紧，建议在 Docker Desktop → Settings → Resources 调大 Virtual disk limit。
6. **Nest 运行的是旧编译产物。** 我先改了 `rootDir`，Nest CLI 实际运行 `dist/src/main`，而新代码被编译到了 `dist/main.js`，所以新路由一直 404。已把 `rootDir` 设为项目根，输出固定为 `dist/src/`，并清掉旧 `dist`。
7. **Prisma 7 的 `migrate dev` 不再自动生成 client。** `dev`、`build` 脚本前都加了 `prisma generate`。
8. **Next.js 16 会自动生成 `AGENTS.md` 并改写 tsconfig。** 保留（它提醒 AI 工具先读 `node_modules/next/dist/docs/`）。
9. **一个小体验问题**：新增表单的错误提示会一直留着，已改为用户修改输入时清除。

## 学到的关键概念

- **Server Component 与 Client Component 的网络视角不同。** 页面渲染在 `web` 容器里，所以取数用 `http://api:3001`（Docker 内部网络）；按钮点击发生在浏览器里，所以用 `http://localhost:3001`（宿主机映射端口）。这就是 `API_URL` 与 `NEXT_PUBLIC_API_URL` 两个变量的由来。
- **`router.refresh()`**：Client Component 改完数据后，让 Server Component 重新取数并刷新，不需要自己维护列表状态。
- **NestJS 的三件套**：`Controller` 管路由，`Service` 管逻辑，`Module` 把它们装配起来；`ValidationPipe` + DTO 让非法请求在进入业务前就被拦住。
- **Prisma 7 的变化**：连接串不再写在 `schema.prisma`，而在 `prisma.config.ts`；运行时必须提供 driver adapter；client 生成为 TypeScript 源码放进 `src/generated/`，不再进 `node_modules`。
- **“锁版本”很重要**：这次三处问题（Prisma、TypeScript、`@types/node`）都来自“默认装最新”。

## 遗留与下阶段调整

- 前端类型目前手写在 `apps/web/lib/api.ts`，阶段 1 迁到 `packages/shared`（zod schema）。
- 还没有测试，也没有 lint。计划在阶段 1 引入后端单元测试与 e2e 的起点，lint 随 CI 在阶段 5 统一加。
- 认证方案（自建简易 JWT 还是 Keycloak 容器）需要在阶段 1 开工前和你确认。
- Docker 磁盘空间见上文第 5 点。
