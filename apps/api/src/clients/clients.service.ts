import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type { AuthUser, ClientCreateInput, ClientUpdateInput } from '@mimic/shared';
import { AuditService } from '../audit/audit.service';
import { Prisma } from '../generated/prisma/client';
import { clientScope } from '../common/access';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class ClientsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  /**
   * 取得「当前用户有权访问」的客户，否则 404。
   * 档案 / 申请 / 文档等子资源模块都先调用它，数据级权限只在这一处实现。
   */
  async getAccessible(user: AuthUser, id: string) {
    const client = await this.prisma.client.findFirst({ where: { id, ...clientScope(user) } });
    if (!client) throw new NotFoundException(`Client ${id} not found`);
    return client;
  }

  async create(user: AuthUser, dto: ClientCreateInput) {
    let brokerId = user.id;
    // 只有管理员可以把客户指派给别的经纪人；经纪人传的 brokerId 一律忽略
    if (user.role === 'ADMIN' && dto.brokerId) {
      const broker = await this.prisma.user.findUnique({ where: { id: dto.brokerId } });
      if (!broker || broker.role !== 'BROKER') throw new BadRequestException('brokerId must refer to a broker');
      brokerId = broker.id;
    }
    const { brokerId: _ignored, ...data } = dto;
    return this.audit
      .run(async (tx, log) => {
        const client = await tx.client.create({ data: { ...data, brokerId } });
        await log({
          actorId: user.id, action: 'client.create', entityType: 'Client',
          entityId: client.id, clientId: client.id, after: client,
        });
        return client;
      })
      .catch(this.mapError);
  }

  findAll(user: AuthUser) {
    return this.prisma.client.findMany({ where: clientScope(user), orderBy: { createdAt: 'desc' } });
  }

  findOne(user: AuthUser, id: string) {
    return this.getAccessible(user, id);
  }

  async update(user: AuthUser, id: string, dto: ClientUpdateInput) {
    const before = await this.getAccessible(user, id);
    return this.audit
      .run(async (tx, log) => {
        const after = await tx.client.update({ where: { id }, data: dto });
        await log({
          actorId: user.id, action: 'client.update', entityType: 'Client',
          entityId: id, clientId: id, before, after,
        });
        return after;
      })
      .catch(this.mapError);
  }

  async remove(user: AuthUser, id: string) {
    const before = await this.getAccessible(user, id);
    // 档案、申请、文档记录随之级联删除（对象存储里的文件暂不清理，见阶段 1 报告「已知限制」）。
    // 审计记录不会被级联删除：它没有外键，并且数据库触发器禁止删除。
    await this.audit.run(async (tx, log) => {
      await tx.client.delete({ where: { id } });
      await log({
        actorId: user.id, action: 'client.delete', entityType: 'Client',
        entityId: id, clientId: id, before,
      });
    });
  }

  private mapError = (e: unknown): never => {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
      throw new ConflictException('Email already in use');
    }
    throw e;
  };
}
