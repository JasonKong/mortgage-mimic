import { Injectable } from '@nestjs/common';
import { ZodError } from 'zod';
import { AuditService } from '../audit/audit.service';
import { ApplicationStateService } from '../applications/application-state.service';
import { PrismaService } from '../prisma/prisma.service';
import { HttpESignProvider, HttpKycProvider, HttpLenderGateway } from './adapters';
import { ProviderError } from './http';
import type { Ack } from './ports';

const KIND_LABEL = { KYC: '身份核验', LENDER: '放款机构递交', ESIGN: '电子签名' } as const;

/** worker 侧：把一个 PENDING 请求真正发给外部系统 */
@Injectable()
export class DispatchService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly state: ApplicationStateService,
    private readonly kyc: HttpKycProvider,
    private readonly lender: HttpLenderGateway,
    private readonly esign: HttpESignProvider,
  ) {}

  private async call(requestId: string): Promise<Ack | null> {
    const r = await this.prisma.integrationRequest.findUnique({ where: { id: requestId }, include: { client: true } });
    if (!r || r.status !== 'PENDING') return null; // 已发出/已结束：任务重复执行时什么都不做
    if (r.kind === 'KYC') return this.kyc.startCheck({ reference: r.id, fullName: r.client.name, email: r.client.email });
    if (r.kind === 'ESIGN') return this.esign.sendForSignature({ reference: r.id, signerName: r.client.name, signerEmail: r.client.email });
    const app = await this.prisma.application.findUnique({
      where: { id: r.applicationId! }, include: { product: { include: { lender: true } } },
    });
    if (!app?.product) throw new ProviderError('The application or its product no longer exists', false);
    return this.lender.submit({
      reference: r.id, lenderName: app.product.lender.name, productName: app.product.name, applicantName: r.client.name,
      loanCents: app.loanAmountCents!, propertyValueCents: app.propertyValueCents!, termYears: app.termYears!,
    });
  }

  /** @param finalAttempt 队列不会再重试时为 true，此时把请求标记为失败 */
  async send(requestId: string, finalAttempt: boolean): Promise<void> {
    let ack: Ack | null;
    try {
      ack = await this.call(requestId);
    } catch (e) {
      const permanent = e instanceof ZodError || (e instanceof ProviderError && !e.retryable);
      await this.recordFailure(requestId, (e as Error).message, permanent || finalAttempt);
      if (permanent) return;
      throw e; // 交给队列按退避策略重试
    }
    if (!ack) return;
    const job = await this.audit.run(async (tx, log) => {
      // 回调可能比我们处理应答还快：只有仍是 PENDING 时才推进，否则只补记对方的引用号
      const res = await tx.integrationRequest.updateMany({
        where: { id: requestId, status: 'PENDING' },
        data: { status: 'SENT', providerRef: ack.providerRef, attempts: { increment: 1 }, lastError: null },
      });
      const r = await tx.integrationRequest.findUniqueOrThrow({ where: { id: requestId } });
      if (res.count !== 1) {
        await tx.integrationRequest.update({ where: { id: requestId }, data: { providerRef: ack.providerRef } });
        return null;
      }
      await log({
        actorId: null, action: 'integration.sent', entityType: 'IntegrationRequest', entityId: r.id, clientId: r.clientId,
        meta: { kind: r.kind, providerRef: ack.providerRef },
      });
      if (r.kind !== 'LENDER') return null;
      const app = await tx.application.findUnique({ where: { id: r.applicationId! } });
      if (app?.status !== 'DOCUMENT_REVIEW') return null;
      return this.state.moveTx(tx, log, app, 'SUBMITTED_TO_LENDER', { actorId: null, note: null, action: 'application.transition' });
    });
    if (job) await this.state.notify(job);
  }

  private async recordFailure(requestId: string, error: string, final: boolean) {
    await this.audit.run(async (tx, log) => {
      const res = await tx.integrationRequest.updateMany({
        where: { id: requestId, status: 'PENDING' },
        data: {
          attempts: { increment: 1 }, lastError: error.slice(0, 500),
          ...(final ? { status: 'FAILED' as const, activeKey: null } : {}),
        },
      });
      if (!final || res.count !== 1) return;
      const r = await tx.integrationRequest.findUniqueOrThrow({ where: { id: requestId }, include: { client: true } });
      await log({
        actorId: null, action: 'integration.failed', entityType: 'IntegrationRequest', entityId: r.id, clientId: r.clientId,
        meta: { kind: r.kind, error: error.slice(0, 500) },
      });
      await tx.notification.create({
        data: {
          userId: r.createdById, kind: 'SYSTEM', title: `${KIND_LABEL[r.kind]}发送失败：${r.client.name}`,
          body: '外部系统暂时不可用，可稍后重新发起。', link: `/clients/${r.clientId}`,
        },
      });
    });
  }
}
