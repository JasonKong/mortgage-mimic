import { ConflictException, Injectable } from '@nestjs/common';
import { JOBS, type ApplicationStatus, type ApplicationStatusChangedJob } from '@mimic/shared';
import type { AuditEntry, Tx } from '../audit/audit.service';
import { CommissionAccrualService } from '../commissions/commission-accrual.service';
import { JobsService } from '../jobs/jobs.service';

/**
 * 状态变更的唯一出口（用户操作、worker、外部回调都走这里），保证：
 * 乐观并发、审计、佣金联动都在同一个事务里；通知在事务提交后入队。
 */
@Injectable()
export class ApplicationStateService {
  constructor(
    private readonly commissions: CommissionAccrualService,
    private readonly jobs: JobsService,
  ) {}

  async moveTx(
    tx: Tx,
    log: (e: AuditEntry) => Promise<unknown>,
    app: { id: string; clientId: string; status: ApplicationStatus },
    to: ApplicationStatus,
    by: { actorId: string | null; note: string | null; action: string },
  ): Promise<ApplicationStatusChangedJob> {
    const from = app.status;
    const res = await tx.application.updateMany({
      where: { id: app.id, status: from },
      data: { status: to, ...(from === 'DRAFT' ? { submittedAt: new Date() } : {}) },
    });
    if (res.count !== 1) throw new ConflictException('The application status was changed by someone else; reload and retry');
    await log({
      actorId: by.actorId, action: by.action, entityType: 'Application', entityId: app.id, clientId: app.clientId,
      before: { status: from }, after: { status: to }, meta: by.note ? { note: by.note } : undefined,
    });
    await this.commissions.onStatusChange(tx, log, app.id, to, by.actorId);
    return { applicationId: app.id, from, to, note: by.note, actorId: by.actorId };
  }

  notify(job: ApplicationStatusChangedJob) {
    return this.jobs.enqueue(JOBS.applicationStatusChanged, job);
  }
}
