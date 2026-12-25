# 走读指南：三条关键链路

按调用顺序读。每条链路后面有一个「弄坏它」的练习：**先猜哪些断言会失败，再运行**。

行号对应提交 `461ccb7`，之后改过代码的话以函数名为准。

## 开始之前

```bash
make up
make smoke     # 应该是 ALL PASSED (338 checks)，先确认起点是好的
```

- 改了 `apps/api` 的代码后等大约 30 秒，让 api 和 worker 重新编译。
- 日志：`make logs`；worker 的日志用 `docker compose logs -f worker`。
- 练习里的 `git checkout -- <文件>` 会丢掉该文件**所有**未提交的修改。

---

## 链路一：一次状态变更

场景：经纪人在申请页点「→ 材料审核中」。要回答的问题：**谁能改、怎么改、改完还发生什么。**

| # | 位置 | 看什么 |
|---|---|---|
| 1 | [transition-panel.tsx:22](../apps/web/components/transition-panel.tsx#L22) | 浏览器只请求自己的 `/api/...` |
| 2 | [route.ts:6](../apps/web/app/api/%5B...path%5D/route.ts#L6) | 代理从 httpOnly cookie 取令牌，加到请求头上。前端 JS 读不到令牌 |
| 3 | [http-context.ts:8](../apps/api/src/observability/http-context.ts#L8) | 为这次请求建立上下文（请求 id，稍后填租户） |
| 4 | [jwt-auth.guard.ts:30](../apps/api/src/auth/jwt-auth.guard.ts#L30) | 验令牌，从中取租户 id，再回库查用户 |
| 5 | [roles.guard.ts:12](../apps/api/src/auth/roles.guard.ts#L12) | 按角色放行 |
| 6 | [applications.controller.ts:56](../apps/api/src/applications/applications.controller.ts#L56) | zod 校验请求体 |
| 7 | [applications.service.ts:101](../apps/api/src/applications/applications.service.ts#L101) | 先按 [clientScope](../apps/api/src/common/access.ts#L11) 取申请（看不到就是 404），再查状态机 `canTransition` |
| 8 | [audit.service.ts:34](../apps/api/src/audit/audit.service.ts#L34) | 开事务：业务写入和审计要么都成功，要么都回滚 |
| 9 | [application-state.service.ts:18](../apps/api/src/applications/application-state.service.ts#L18) | **状态变更的唯一出口**：带旧状态条件的更新、写审计、算佣金 |
| 10 | [commission-accrual.service.ts:9](../apps/api/src/commissions/commission-accrual.service.ts#L9) | 批准时计提，放款时应付，拒绝时取消 |
| 11 | [jobs.service.ts:30](../apps/api/src/jobs/jobs.service.ts#L30) | 事务**提交后**入队，任务带上租户 id 和 trace id |
| 12 | [processor.service.ts:70](../apps/api/src/worker/processor.service.ts#L70) | worker 发站内通知和邮件（邮件看 http://localhost:8026 ） |

**想一想**
- 第 9 步为什么用 `updateMany` 加 `where: { status: from }`，而不是直接 `update`？
- 第 11 步如果入队失败会怎样？（这就是「事务性发件箱」要解决的问题。）
- 第 12 步的 `notified` 标记在防什么？

### 弄坏它：拿掉佣金联动

在 [application-state.service.ts:35](../apps/api/src/applications/application-state.service.ts#L35) 注释掉 `await this.commissions.onStatusChange(...)`，等编译完运行 `make smoke`。

<details><summary>实际结果（先猜再看）</summary>

338 项里失败 11 项：批准后没有预计佣金、金额为空、放款后没有转应付、无法标记付款、撤销后没有取消等。其中几条是 `Cannot POST /commissions//pay`，是拿不到佣金 id 引起的连带失败。看失败时要先找第一条。

</details>

恢复：

```bash
git checkout -- apps/api/src/applications/application-state.service.ts
```

---

## 链路二：一次放款机构递交

场景：在「材料审核中」的申请页点「递交放款机构」。要回答的问题：**对方又慢又不可靠时，怎样做到不丢、不重。**

**去程**

| # | 位置 | 看什么 |
|---|---|---|
| 1 | [integrations-panel.tsx:93](../apps/web/components/integrations-panel.tsx#L93) | 发起请求；之后每 2 秒刷新（[usePolling](../apps/web/components/integrations-panel.tsx#L15)） |
| 2 | [integrations.controller.ts:22](../apps/api/src/integrations/integrations.controller.ts#L22) | 返回 202：只是「收到了」 |
| 3 | [integrations.service.ts:97](../apps/api/src/integrations/integrations.service.ts#L97) | 三道前置检查：状态、身份核验、产品合格 |
| 4 | [integrations.service.ts:62](../apps/api/src/integrations/integrations.service.ts#L62) | 落库并入队。`activeKey` 唯一约束防止同时发两份 |
| 5 | [dispatch.service.ts:40](../apps/api/src/integrations/dispatch.service.ts#L40) | worker 发送；区分可重试和不可重试的失败 |
| 6 | [adapters.ts:28](../apps/api/src/integrations/adapters.ts#L28) | 防腐层：把我们的词汇翻译成对方的字段 |
| 7 | [http.ts:17](../apps/api/src/integrations/http.ts#L17) | 超时、退避加抖动、同一个幂等键 |
| 8 | [mock-providers/main.ts:54](../apps/api/src/mock-providers/main.ts#L54) | 「别人家的系统」：随机 503、按幂等键去重、稍后回调 |

**回程**

| # | 位置 | 看什么 |
|---|---|---|
| 9 | [integrations.controller.ts:34](../apps/api/src/integrations/integrations.controller.ts#L34) | 公开接口，没有 JWT |
| 10 | [signature.ts:10](../apps/api/src/integrations/signature.ts#L10) | 身份靠签名：时间戳加原始请求体 |
| 11 | [integrations.service.ts:124](../apps/api/src/integrations/integrations.service.ts#L124) | 验签、解析，再按请求引用找到租户 |
| 12 | [integrations.service.ts:149](../apps/api/src/integrations/integrations.service.ts#L149) | 「记下事件」和「产生效果」在同一事务 |
| 13 | [integrations.service.ts:160](../apps/api/src/integrations/integrations.service.ts#L160) | 迟到、乱序、不允许的流转：只记录，不强改 |

**想一想**
- 超时了，我们并不知道对方有没有收到。为什么还敢重试？
- 回调比 worker 记下「已发送」更早到达时怎么办？（看第 5 步和第 13 步。）
- 对方受理后永远不回调，会发生什么？（目前没有处理。）

### 弄坏它：拿掉回调去重

在 [integrations.service.ts:149](../apps/api/src/integrations/integrations.service.ts#L149) 注释掉 `await tx.webhookEvent.create(...)`，运行 `make smoke`。佣金会被计提两次吗？

<details><summary>实际结果</summary>

只失败 1 项：`识别为重复: expected 'duplicate', got 'ignored'`。佣金**没有**重复计提，因为请求已经是终态，第二次回调在第 13 步被忽略；`commissions.applicationId` 的唯一约束是再下一层。

这说明防护是分层的。接着想：哪种回调只有去重表能挡住？提示：看 `conditionally_approved` 这种非终态事件重复到达时会发生什么。

</details>

恢复：

```bash
git checkout -- apps/api/src/integrations/integrations.service.ts
```

---

## 链路三：租户隔离

要回答的问题：**代码里漏写过滤条件时，为什么还是看不到别家的数据。**

| # | 位置 | 看什么 |
|---|---|---|
| 1 | [auth.service.ts:40](../apps/api/src/auth/auth.service.ts#L40) | 登录时还不知道租户，用窄口函数按邮箱查；令牌里带 `tid` |
| 2 | [jwt-auth.guard.ts:37](../apps/api/src/auth/jwt-auth.guard.ts#L37) | 租户来自签过名的令牌，客户端改不了 |
| 3 | [tenant-context.ts:8](../apps/api/src/prisma/tenant-context.ts#L8) | `AsyncLocalStorage`：不用层层传参 |
| 4 | [prisma.service.ts:36](../apps/api/src/prisma/prisma.service.ts#L36) | 每个租户一个连接池，建连接时固定 `app.tenant_id` |
| 5 | [prisma.service.ts:61](../apps/api/src/prisma/prisma.service.ts#L61) | 启动自检：超级用户会无视行级安全 |
| 6 | [migration.sql:85](../apps/api/prisma/migrations/20261226000000_multi_tenancy/migration.sql#L85) | 应用专用角色 |
| 7 | [migration.sql:105](../apps/api/prisma/migrations/20261226000000_multi_tenancy/migration.sql#L105) | `clients` 的策略：`USING` 管读，`WITH CHECK` 管写 |
| 8 | [migration.sql:154](../apps/api/prisma/migrations/20261226000000_multi_tenancy/migration.sql#L154) | `notes` 的策略还要求父记录可见，因为外键检查不受行级安全限制 |
| 9 | [migration.sql:208](../apps/api/prisma/migrations/20261226000000_multi_tenancy/migration.sql#L208) | 仅有的跨租户出口，只返回租户 id |

亲手试一下（用应用账号，不设租户和设租户各查一次）：

```bash
docker compose exec db psql "postgresql://mimic_app:mimic_app@localhost:5432/mimic" -c "select name from clients"
```

```bash
docker compose exec db psql "postgresql://mimic_app:mimic_app@localhost:5432/mimic?options=-c%20app.tenant_id%3D22222222-2222-4222-8222-222222222222" -c "select name from clients"
```

**想一想**
- `clientScope` 对 ADMIN 返回 `{}`。没有行级安全的话这意味着什么？
- `make psql` 用的账号为什么能看到所有租户？

### 弄坏它：关掉一张表的行级安全

不用改代码，只改开发库。**这个练习会真的弄脏数据**（测试里的「攻击」会得手），做完按下面三步清理。

```bash
docker compose exec -T db psql -U mimic -d mimic -c 'ALTER TABLE clients DISABLE ROW LEVEL SECURITY'
```

```bash
make smoke
```

<details><summary>实际结果</summary>

338 项里失败 17 项：对手公司的管理员看到了全部客户，还能改名、删除别家客户。应用层的 `clientScope` 对管理员不加任何条件，隔离完全靠数据库这一层。

</details>

清理（顺序不能省）：

```bash
docker compose exec -T db psql -U mimic -d mimic -c 'ALTER TABLE clients ENABLE ROW LEVEL SECURITY'
```

```bash
docker compose exec -T db psql -U mimic -d mimic -c "delete from clients where id='z'"
```

```bash
make smoke
```

第二条删掉的是测试趁机插进去的假客户，不删的话最后一次冒烟仍会失败 2 项。

---

## 读完之后

能不看代码讲清楚这三件事，就可以动手做改进了：

1. 为什么状态变更只能有一个出口。
2. 「至少一次投递」加「幂等处理」如何配合。
3. 应用层权限和数据库行级安全各挡什么。

推荐的第一个改进是**事务性发件箱**：在业务事务里写一条待发送记录，由单独的进程投递到队列。先自己写一个能复现「任务丢失」的测试（例如停掉 redis 后做一次状态变更），再改代码让它通过。
