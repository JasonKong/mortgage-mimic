import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import {
  applicationSubmitSchema, type ApplicationDraftInput, type AuthUser,
} from '@mimic/shared';
import { clientScope } from '../common/access';
import { parseOrThrow } from '../common/zod.pipe';
import { ClientsService } from '../clients/clients.service';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class ApplicationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly clients: ClientsService,
  ) {}

  /** 申请本身没有 brokerId，权限通过它所属的客户判定 */
  private async getAccessible(user: AuthUser, id: string) {
    const app = await this.prisma.application.findFirst({ where: { id, client: clientScope(user) } });
    if (!app) throw new NotFoundException(`Application ${id} not found`);
    return app;
  }

  private async getEditable(user: AuthUser, id: string) {
    const app = await this.getAccessible(user, id);
    if (app.status !== 'DRAFT') throw new ConflictException('Only draft applications can be changed');
    return app;
  }

  async listForClient(user: AuthUser, clientId: string) {
    await this.clients.getAccessible(user, clientId);
    return this.prisma.application.findMany({ where: { clientId }, orderBy: { createdAt: 'desc' } });
  }

  async createDraft(user: AuthUser, clientId: string, draft: ApplicationDraftInput) {
    await this.clients.getAccessible(user, clientId);
    return this.prisma.application.create({ data: { ...draft, clientId } });
  }

  findOne(user: AuthUser, id: string) {
    return this.getAccessible(user, id);
  }

  async saveDraft(user: AuthUser, id: string, draft: ApplicationDraftInput) {
    await this.getEditable(user, id);
    // null 表示清空该字段，undefined（未传）表示不改
    return this.prisma.application.update({ where: { id }, data: draft });
  }

  /** 提交：校验的是「已保存」的草稿，所以前端必须先保存再提交 */
  async submit(user: AuthUser, id: string) {
    const app = await this.getEditable(user, id);
    parseOrThrow(applicationSubmitSchema, {
      purpose: app.purpose ?? undefined,
      propertyAddress: app.propertyAddress ?? undefined,
      propertyValueCents: app.propertyValueCents ?? undefined,
      depositCents: app.depositCents,
      loanAmountCents: app.loanAmountCents ?? undefined,
      termYears: app.termYears ?? undefined,
      notes: app.notes,
    });
    return this.prisma.application.update({ where: { id }, data: { status: 'SUBMITTED', submittedAt: new Date() } });
  }

  async removeDraft(user: AuthUser, id: string) {
    await this.getEditable(user, id);
    await this.prisma.application.delete({ where: { id } });
  }
}
