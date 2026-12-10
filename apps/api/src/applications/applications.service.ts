import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import {
  JOBS, applicationSubmitSchema, canTransition, type ApplicationDraftInput, type ApplicationListQuery,
  type ApplicationStatus, type ApplicationStatusChangedJob, type AuthUser, type TransitionInput,
} from '@mimic/shared';
import { AuditService } from '../audit/audit.service';
import { clientScope } from '../common/access';
import { parseOrThrow } from '../common/zod.pipe';
import { ClientsService } from '../clients/clients.service';
import { JobsService } from '../jobs/jobs.service';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class ApplicationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly clients: ClientsService,
    private readonly audit: AuditService,
    private readonly jobs: JobsService,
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

  /** 看板 / 列表：按可见范围过滤，可按状态与客户名筛选 */
  list(user: AuthUser, query: ApplicationListQuery) {
    return this.prisma.application.findMany({
      where: {
        ...(query.status ? { status: query.status } : {}),
        client: {
          ...clientScope(user),
          ...(query.q ? { name: { contains: query.q, mode: 'insensitive' as const } } : {}),
        },
      },
      include: { client: { select: { id: true, name: true } } },
      orderBy: { updatedAt: 'desc' },
      take: 300,
    });
  }

  async listForClient(user: AuthUser, clientId: string) {
    await this.clients.getAccessible(user, clientId);
    return this.prisma.application.findMany({ where: { clientId }, orderBy: { createdAt: 'desc' } });
  }

  async createDraft(user: AuthUser, clientId: string, draft: ApplicationDraftInput) {
    await this.clients.getAccessible(user, clientId);
    return this.audit.run(async (tx, log) => {
      const app = await tx.application.create({ data: { ...draft, clientId } });
      await log({
        actorId: user.id, action: 'application.create', entityType: 'Application',
        entityId: app.id, clientId, after: app,
      });
      return app;
    });
  }

  findOne(user: AuthUser, id: string) {
    return this.getAccessible(user, id);
  }

  async saveDraft(user: AuthUser, id: string, draft: ApplicationDraftInput) {
    const before = await this.getEditable(user, id);
    // null 表示清空该字段，undefined（未传）表示不改
    return this.audit.run(async (tx, log) => {
      const after = await tx.application.update({ where: { id }, data: draft });
      await log({
        actorId: user.id, action: 'application.save_draft', entityType: 'Application',
        entityId: id, clientId: before.clientId, before, after,
      });
      return after;
    });
  }

  /** 提交：校验的是「已保存」的草稿，所以前端必须先保存再提交。DRAFT → SUBMITTED 只能走这里。 */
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
    return this.move(user, app, 'SUBMITTED', null, 'application.submit');
  }

  /** 经纪人推进状态。只有状态机允许的流转才能成功。 */
  async transition(user: AuthUser, id: string, dto: TransitionInput) {
    const app = await this.getAccessible(user, id);
    if (app.status === 'DRAFT') throw new BadRequestException('A draft must be submitted via /submit');
    if (!canTransition(app.status, dto.to)) {
      throw new ConflictException(`Cannot move an application from ${app.status} to ${dto.to}`);
    }
    return this.move(user, app, dto.to, dto.note ?? null, 'application.transition');
  }

  async removeDraft(user: AuthUser, id: string) {
    const before = await this.getEditable(user, id);
    await this.audit.run(async (tx, log) => {
      await tx.application.delete({ where: { id } });
      await log({
        actorId: user.id, action: 'application.delete', entityType: 'Application',
        entityId: id, clientId: before.clientId, before,
      });
    });
  }

  /**
   * 状态变更的唯一出口。
   * - 乐观并发：updateMany 带上 `status: from`，如果别人刚刚改过状态，count 为 0，我们返回 409，而不是覆盖对方。
   * - 状态变更 + 审计在同一事务；事务提交后再入队通知任务。
   */
  private async move(
    user: AuthUser,
    app: { id: string; clientId: string; status: ApplicationStatus },
    to: ApplicationStatus,
    note: string | null,
    action: string,
  ) {
    const from = app.status;
    const updated = await this.audit.run(async (tx, log) => {
      const res = await tx.application.updateMany({
        where: { id: app.id, status: from },
        data: { status: to, ...(from === 'DRAFT' ? { submittedAt: new Date() } : {}) },
      });
      if (res.count !== 1) throw new ConflictException('The application status was changed by someone else; reload and retry');
      await log({
        actorId: user.id, action, entityType: 'Application', entityId: app.id, clientId: app.clientId,
        before: { status: from }, after: { status: to }, meta: note ? { note } : undefined,
      });
      return tx.application.findUniqueOrThrow({ where: { id: app.id } });
    });
    const job: ApplicationStatusChangedJob = { applicationId: app.id, from, to, note, actorId: user.id };
    await this.jobs.enqueue(JOBS.applicationStatusChanged, job);
    return updated;
  }
}
