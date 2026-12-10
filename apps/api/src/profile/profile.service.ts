import { Injectable, NotFoundException } from '@nestjs/common';
import {
  assetSchema, householdMemberSchema, incomeSchema, liabilitySchema, type AuthUser,
} from '@mimic/shared';
import type { ZodObject, ZodType } from 'zod';
import { AuditService, Tx } from '../audit/audit.service';
import { parseOrThrow } from '../common/zod.pipe';
import { ClientsService } from '../clients/clients.service';
import { PrismaService } from '../prisma/prisma.service';

// 四类档案条目结构相似，用一张配置表驱动同一套增删改查，避免复制四份代码。
// 代价是 Prisma delegate 在这里只能按「最小公共接口」使用，丢失了精确类型 —— 类型安全由 zod schema 兜底。
const KINDS = {
  household: {
    model: 'householdMember',
    entity: 'HouseholdMember',
    schema: householdMemberSchema,
    // Prisma 的 @db.Date 字段需要 Date 对象，而 API 传的是 'YYYY-MM-DD' 字符串
    prepare: (d: Record<string, unknown>) =>
      typeof d.dateOfBirth === 'string' ? { ...d, dateOfBirth: new Date(d.dateOfBirth) } : d,
  },
  incomes: { model: 'income', entity: 'Income', schema: incomeSchema },
  assets: { model: 'asset', entity: 'Asset', schema: assetSchema },
  liabilities: { model: 'liability', entity: 'Liability', schema: liabilitySchema },
} as const;

export type ProfileKind = keyof typeof KINDS;
export const PROFILE_KINDS = Object.keys(KINDS) as ProfileKind[];

interface Delegate {
  findMany(args: object): Promise<unknown[]>;
  findFirst(args: object): Promise<unknown | null>;
  create(args: object): Promise<{ id: string }>;
  update(args: object): Promise<{ id: string }>;
  delete(args: object): Promise<unknown>;
}

@Injectable()
export class ProfileService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly clients: ClientsService,
    private readonly audit: AuditService,
  ) {}

  /** db 可以是普通 PrismaService，也可以是事务里的 tx，所以写操作能和审计放进同一个事务 */
  private delegate(db: PrismaService | Tx, kind: ProfileKind): Delegate {
    return (db as unknown as Record<string, Delegate>)[KINDS[kind].model];
  }

  private prepare(kind: ProfileKind, data: Record<string, unknown>) {
    const cfg = KINDS[kind] as { prepare?: (d: Record<string, unknown>) => Record<string, unknown> };
    return cfg.prepare ? cfg.prepare(data) : data;
  }

  /** 一次取回全部四类，客户详情页和后续的还款能力计算都用得上 */
  async getAll(user: AuthUser, clientId: string) {
    await this.clients.getAccessible(user, clientId);
    const [household, incomes, assets, liabilities] = await Promise.all(
      PROFILE_KINDS.map((k) => this.delegate(this.prisma, k).findMany({ where: { clientId }, orderBy: { id: 'asc' } })),
    );
    return { household, incomes, assets, liabilities };
  }

  async list(user: AuthUser, clientId: string, kind: ProfileKind) {
    await this.clients.getAccessible(user, clientId);
    return this.delegate(this.prisma, kind).findMany({ where: { clientId }, orderBy: { id: 'asc' } });
  }

  async create(user: AuthUser, clientId: string, kind: ProfileKind, body: unknown) {
    await this.clients.getAccessible(user, clientId);
    const schema = KINDS[kind].schema as unknown as ZodType<Record<string, unknown>>;
    const data = parseOrThrow(schema, body);
    return this.audit.run(async (tx, log) => {
      const item = await this.delegate(tx, kind).create({ data: { ...this.prepare(kind, data), clientId } });
      await log({
        actorId: user.id, action: 'profile.create', entityType: KINDS[kind].entity,
        entityId: item.id, clientId, after: item, meta: { kind },
      });
      return item;
    });
  }

  async update(user: AuthUser, clientId: string, kind: ProfileKind, itemId: string, body: unknown) {
    await this.clients.getAccessible(user, clientId);
    const before = await this.getItem(kind, clientId, itemId);
    // PATCH 只改请求里出现的字段（partial 之后 zod 的 default 不能把没传的字段重置掉）
    const schema = (KINDS[kind].schema as unknown as ZodObject).partial() as unknown as ZodType<Record<string, unknown>>;
    const parsed = parseOrThrow(schema, body);
    const present = Object.fromEntries(Object.entries(parsed).filter(([k]) => k in (body as object)));
    return this.audit.run(async (tx, log) => {
      const after = await this.delegate(tx, kind).update({ where: { id: itemId }, data: this.prepare(kind, present) });
      await log({
        actorId: user.id, action: 'profile.update', entityType: KINDS[kind].entity,
        entityId: itemId, clientId, before, after, meta: { kind },
      });
      return after;
    });
  }

  async remove(user: AuthUser, clientId: string, kind: ProfileKind, itemId: string) {
    await this.clients.getAccessible(user, clientId);
    const before = await this.getItem(kind, clientId, itemId);
    await this.audit.run(async (tx, log) => {
      await this.delegate(tx, kind).delete({ where: { id: itemId } });
      await log({
        actorId: user.id, action: 'profile.delete', entityType: KINDS[kind].entity,
        entityId: itemId, clientId, before, meta: { kind },
      });
    });
  }

  // 条目必须属于该客户，否则 404（防止用别的客户的 itemId 越权）
  private async getItem(kind: ProfileKind, clientId: string, itemId: string) {
    const item = await this.delegate(this.prisma, kind).findFirst({ where: { id: itemId, clientId } });
    if (!item) throw new NotFoundException(`${kind} item ${itemId} not found`);
    return item;
  }
}
