import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type { AuthUser, ClientCreateInput, ClientUpdateInput } from '@mimic/shared';
import { Prisma } from '../generated/prisma/client';
import { clientScope } from '../common/access';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class ClientsService {
  constructor(private readonly prisma: PrismaService) {}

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
    return this.prisma.client.create({ data: { ...data, brokerId } }).catch(this.mapError);
  }

  findAll(user: AuthUser) {
    return this.prisma.client.findMany({ where: clientScope(user), orderBy: { createdAt: 'desc' } });
  }

  findOne(user: AuthUser, id: string) {
    return this.getAccessible(user, id);
  }

  async update(user: AuthUser, id: string, dto: ClientUpdateInput) {
    await this.getAccessible(user, id);
    return this.prisma.client.update({ where: { id }, data: dto }).catch(this.mapError);
  }

  async remove(user: AuthUser, id: string) {
    await this.getAccessible(user, id);
    // 档案、申请、文档记录随之级联删除（对象存储里的文件暂不清理，见阶段 1 报告「已知限制」）
    await this.prisma.client.delete({ where: { id } });
  }

  private mapError = (e: unknown): never => {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
      throw new ConflictException('Email already in use');
    }
    throw e;
  };
}
