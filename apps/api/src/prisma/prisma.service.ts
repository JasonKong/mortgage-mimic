import { Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../generated/prisma/client';
import { currentTenantId } from './tenant-context';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_CLIENTS = 50;

export interface PrismaService extends PrismaClient {}

/**
 * 每个租户一个 PrismaClient（各自的小连接池），连接建立时就固定 app.tenant_id，
 * 行级安全据此过滤。this.prisma.xxx 会按当前上下文自动选到对应的 client。
 *
 * 为什么不在每个事务里 SET LOCAL：那需要拦截每一次查询，还要处理 Prisma 的查询合批
 * （不同请求的 findUnique 可能被合并执行）。按租户分池让隔离是结构性的；代价是连接数随
 * 活跃租户增长，租户很多时应改成 SET LOCAL 或外部连接池。
 *
 * 没有租户上下文时用「无租户」client：app.tenant_id 为空，RLS 下什么都查不到（默认拒绝）。
 */
@Injectable()
export class PrismaService implements OnModuleInit, OnModuleDestroy {
  private readonly clients = new Map<string, PrismaClient>();

  constructor() {
    return new Proxy(this, {
      get(self, prop) {
        if (prop in self) return Reflect.get(self, prop, self);
        const client = self.current();
        const value = Reflect.get(client, prop, client);
        return typeof value === 'function' ? value.bind(client) : value;
      },
    });
  }

  private current(): PrismaClient {
    const tenantId = currentTenantId() ?? '';
    if (tenantId && !UUID.test(tenantId)) throw new Error('Invalid tenant id'); // 会拼进连接参数，必须校验
    let client = this.clients.get(tenantId);
    if (client) {
      this.clients.delete(tenantId); // 重新插入 = 移到最近使用
    } else {
      client = new PrismaClient({
        omit: { client: { taxNumberEnc: true } }, // 默认任何查询都不带出密文
        adapter: new PrismaPg({
          connectionString: process.env.DATABASE_URL, max: tenantId ? 3 : 5, idleTimeoutMillis: 10_000,
          ...(tenantId ? { options: `-c app.tenant_id=${tenantId}` } : {}),
        }),
      });
      if (this.clients.size >= MAX_CLIENTS) {
        const [oldest, old] = this.clients.entries().next().value!;
        this.clients.delete(oldest);
        void old.$disconnect();
      }
    }
    this.clients.set(tenantId, client);
    return client;
  }

  /** 启动自检：超级用户或 BYPASSRLS 账号会让行级安全静默失效，宁可启动失败 */
  async onModuleInit() {
    const [role] = await this.current().$queryRaw<{ rolsuper: boolean; rolbypassrls: boolean }[]>`
      SELECT rolsuper, rolbypassrls FROM pg_roles WHERE rolname = current_user`;
    if (role.rolsuper || role.rolbypassrls) throw new Error('DATABASE_URL must use a role that is subject to row-level security');
  }

  async onModuleDestroy() {
    await Promise.all([...this.clients.values()].map((c) => c.$disconnect()));
  }

  // ---- 跨租户的窄口查询：只返回租户 id，由数据库里的 SECURITY DEFINER 函数实现 ----
  private async lookup(rows: Promise<{ id: string | null }[]>) {
    return (await rows)[0]?.id ?? undefined;
  }
  tenantOfUserEmail(email: string) {
    return this.lookup(this.current().$queryRaw`SELECT tenant_of_user_email(${email}) AS id`);
  }
  tenantOfInvitation(tokenHash: string) {
    return this.lookup(this.current().$queryRaw`SELECT tenant_of_invitation(${tokenHash}) AS id`);
  }
  tenantOfIntegrationRequest(requestId: string) {
    return this.lookup(this.current().$queryRaw`SELECT tenant_of_integration_request(${requestId}) AS id`);
  }
  async allTenantIds() {
    return (await this.current().$queryRaw<{ id: string }[]>`SELECT id FROM all_tenant_ids() AS id`).map((r) => r.id);
  }
}
