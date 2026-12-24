import { Injectable } from '@nestjs/common';
import { commissionAmounts } from '@mimic/calc';
import type { ApplicationStatus } from '@mimic/shared';
import type { AuditEntry, Tx } from '../audit/audit.service';

// 佣金随申请状态联动：批准 → 预计；放款 → 应付；拒绝 → 取消。
@Injectable()
export class CommissionAccrualService {
  async onStatusChange(
    tx: Tx, log: (e: AuditEntry) => Promise<unknown>, applicationId: string, to: ApplicationStatus, actorId: string | null,
  ) {
    if (to === 'APPROVED') return this.accrue(tx, log, applicationId, actorId);
    if (to !== 'SETTLED' && to !== 'DECLINED') return;
    const c = await tx.commission.findUnique({ where: { applicationId } });
    // 已付款的佣金不在这里改动（追回属于另一套流程）
    if (!c || c.status === 'PAID' || c.status === 'CANCELLED') return;
    const next = to === 'SETTLED' ? ('PAYABLE' as const) : ('CANCELLED' as const);
    await tx.commission.update({ where: { id: c.id }, data: { status: next, ...(to === 'SETTLED' ? { payableAt: new Date() } : {}) } });
    await log({
      actorId, action: next === 'PAYABLE' ? 'commission.payable' : 'commission.cancel', entityType: 'Commission', entityId: c.id,
      clientId: c.clientId, before: { status: c.status }, after: { status: next },
    });
  }

  private async accrue(tx: Tx, log: (e: AuditEntry) => Promise<unknown>, applicationId: string, actorId: string | null) {
    const app = await tx.application.findUniqueOrThrow({
      where: { id: applicationId },
      include: { client: true, product: { include: { lender: { include: { commissionRule: true } } } } },
    });
    const rule = app.product?.lender.commissionRule;
    // 没有经系统选定产品（例如线下递交后手动推进）就无法计算，不猜
    if (!app.product || !rule || app.loanAmountCents == null) return;
    const terms = { upfrontBps: rule.upfrontBps, trailBps: rule.trailBps, brokerShareBps: rule.brokerShareBps };
    const c = await tx.commission.create({
      data: {
        applicationId, clientId: app.clientId, clientName: app.client.name, brokerId: app.client.brokerId,
        lenderName: app.product.lender.name, productName: app.product.name, loanCents: app.loanAmountCents,
        ...terms, ...commissionAmounts({ loanCents: app.loanAmountCents, ...terms }),
      },
    });
    await log({ actorId, action: 'commission.accrue', entityType: 'Commission', entityId: c.id, clientId: app.clientId, after: c });
  }
}
