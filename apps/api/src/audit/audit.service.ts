import { Injectable } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';

export type Tx = Prisma.TransactionClient;

export interface AuditEntry {
  /** null = 系统（后台任务）或未登录（如登录失败） */
  actorId: string | null;
  /** 动词式命名：<对象>.<动作>，如 application.transition */
  action: string;
  entityType: string;
  entityId?: string | null;
  clientId?: string | null;
  before?: unknown;
  after?: unknown;
  meta?: unknown;
}

// 先转成纯 JSON：去掉 Date、Decimal 等对象，保证快照可序列化，也避免后续被引用修改
// 审计记录删不掉，敏感字段一旦写进去就永远留着：这里再过滤一道（查询层本来就默认不带出）
const SECRET_KEYS = new Set(['passwordHash', 'taxNumberEnc', 'tokenHash']);
const strip = (k: string, val: unknown) => (SECRET_KEYS.has(k) ? undefined : val);
const snap = (v: unknown) => (v === undefined ? undefined : (JSON.parse(JSON.stringify(v, strip)) as Prisma.InputJsonValue));

@Injectable()
export class AuditService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * 在**同一个数据库事务**里完成「业务写入 + 写审计」：要么都成功，要么都回滚。
   * 这样不会出现「改了数据却没留痕」，也不会出现「留了痕但改动没生效」。
   */
  run<T>(fn: (tx: Tx, log: (e: AuditEntry) => Promise<unknown>) => Promise<T>): Promise<T> {
    return this.prisma.$transaction((tx) => fn(tx, (e) => this.write(tx, e)));
  }

  /** 单独写一条审计（不伴随业务写入，如登录成功/失败） */
  write(db: Tx | PrismaService, e: AuditEntry) {
    // createMany 不带 RETURNING：没有租户上下文时写得进去、读不回来
    return db.auditEvent.createMany({
      data: {
        actorId: e.actorId,
        action: e.action,
        entityType: e.entityType,
        entityId: e.entityId ?? null,
        clientId: e.clientId ?? null,
        before: snap(e.before),
        after: snap(e.after),
        meta: snap(e.meta),
      },
    });
  }
}
