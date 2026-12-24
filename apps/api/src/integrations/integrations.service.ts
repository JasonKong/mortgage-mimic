import {
  BadRequestException, ConflictException, Injectable, NotFoundException, UnauthorizedException, UnprocessableEntityException,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import {
  JOBS, canTransition, type ApplicationStatus, type ApplicationStatusChangedJob, type AuthUser, type SendIntegrationJob,
} from '@mimic/shared';
import { ApplicationStateService } from '../applications/application-state.service';
import { AuditService, type Tx } from '../audit/audit.service';
import { clientScope } from '../common/access';
import { ClientsService } from '../clients/clients.service';
import { Prisma, type IntegrationKind, type IntegrationRequest } from '../generated/prisma/client';
import { JobsService } from '../jobs/jobs.service';
import { PrismaService } from '../prisma/prisma.service';
import { runInTenant } from '../prisma/tenant-context';
import { ProductsService } from '../products/products.service';
import { HttpESignProvider, HttpKycProvider, HttpLenderGateway } from './adapters';
import type { ProviderEvent } from './ports';
import { verifyWebhook } from './signature';

export const PROVIDERS = ['kyc', 'lender', 'esign'] as const;
export type ProviderName = (typeof PROVIDERS)[number];
const SECRET_ENV: Record<ProviderName, string> = {
  kyc: 'WEBHOOK_SECRET_KYC', lender: 'WEBHOOK_SECRET_LENDER', esign: 'WEBHOOK_SECRET_ESIGN',
};
const isUniqueViolation = (e: unknown) => e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002';
type Log = Parameters<Parameters<AuditService['run']>[0]>[1];

@Injectable()
export class IntegrationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly jobs: JobsService,
    private readonly clients: ClientsService,
    private readonly products: ProductsService,
    private readonly state: ApplicationStateService,
    private readonly kyc: HttpKycProvider,
    private readonly lender: HttpLenderGateway,
    private readonly esign: HttpESignProvider,
  ) {}

  // ---- 查询 ----
  async listForClient(user: AuthUser, clientId: string) {
    await this.clients.getAccessible(user, clientId);
    return this.prisma.integrationRequest.findMany({ where: { clientId }, orderBy: { createdAt: 'desc' }, omit: { activeKey: true } });
  }

  private async getApp(user: AuthUser, id: string) {
    const app = await this.prisma.application.findFirst({ where: { id, client: clientScope(user) } });
    if (!app) throw new NotFoundException(`Application ${id} not found`);
    return app;
  }

  async listForApplication(user: AuthUser, applicationId: string) {
    await this.getApp(user, applicationId);
    return this.prisma.integrationRequest.findMany({ where: { applicationId }, orderBy: { createdAt: 'desc' }, omit: { activeKey: true } });
  }

  // ---- 发起请求 ----
  /** 只落库 + 入队，立即返回 202。真正的外部调用在 worker 里，慢或失败都不拖住用户请求。 */
  private async start(
    user: AuthUser, kind: IntegrationKind, clientId: string, applicationId: string | null,
    extra?: (tx: Tx, log: Log) => Promise<unknown>,
  ) {
    const id = randomUUID();
    let request: IntegrationRequest;
    try {
      request = await this.audit.run(async (tx, log) => {
        const r = await tx.integrationRequest.create({
          data: { id, kind, clientId, applicationId, createdById: user.id, activeKey: `${kind}:${applicationId ?? clientId}` },
        });
        await extra?.(tx, log);
        await log({
          actorId: user.id, action: 'integration.request', entityType: 'IntegrationRequest', entityId: id, clientId,
          meta: { kind, applicationId },
        });
        return r;
      });
    } catch (e) {
      if (isUniqueViolation(e)) throw new ConflictException('A request of this type is already in progress');
      throw e;
    }
    const job: SendIntegrationJob = { requestId: id };
    await this.jobs.enqueue(JOBS.sendIntegration, job, {
      attempts: Number(process.env.INTEGRATION_ATTEMPTS ?? 4), backoff: { type: 'exponential', delay: 500 },
    });
    const { activeKey: _k, ...dto } = request;
    return dto;
  }

  async startKyc(user: AuthUser, clientId: string) {
    await this.clients.getAccessible(user, clientId);
    return this.start(user, 'KYC', clientId, null);
  }

  async submitToLender(user: AuthUser, applicationId: string, productId: string) {
    const app = await this.getApp(user, applicationId);
    if (app.status !== 'DOCUMENT_REVIEW') throw new ConflictException('Only applications in document review can be sent to a lender');
    const kyc = await this.prisma.integrationRequest.findFirst({
      where: { clientId: app.clientId, kind: 'KYC', status: { in: ['SUCCEEDED', 'REJECTED'] } }, orderBy: { createdAt: 'desc' },
    });
    if (kyc?.status !== 'SUCCEEDED') throw new UnprocessableEntityException('The client has not passed identity verification');
    const { matches } = await this.products.matchesForApplication(user, applicationId);
    const match = matches.find((m) => m.product.id === productId);
    if (!match) throw new BadRequestException('Unknown or inactive product');
    if (!match.eligible) throw new UnprocessableEntityException(match.failures.map((f) => f.message));
    return this.start(user, 'LENDER', app.clientId, applicationId, async (tx, log) => {
      await tx.application.update({ where: { id: applicationId }, data: { productId } });
      await log({
        actorId: user.id, action: 'application.select_product', entityType: 'Application', entityId: applicationId,
        clientId: app.clientId, before: { productId: app.productId }, after: { productId },
      });
    });
  }

  async sendForSignature(user: AuthUser, applicationId: string) {
    const app = await this.getApp(user, applicationId);
    if (app.status !== 'APPROVED') throw new ConflictException('Only approved applications can be sent for signature');
    return this.start(user, 'ESIGN', app.clientId, applicationId);
  }

  // ---- 回调 ----
  async receive(provider: ProviderName, headers: { timestamp?: string; signature?: string }, rawBody: Buffer | undefined) {
    const secret = process.env[SECRET_ENV[provider]];
    // 没配密钥就一律拒绝（fail closed），不能退化成「不验签」
    if (!secret || !rawBody || !verifyWebhook(secret, headers.timestamp, headers.signature, rawBody)) {
      throw new UnauthorizedException('Invalid webhook signature');
    }
    let event: ProviderEvent<string>;
    try {
      const adapter = { kyc: this.kyc, lender: this.lender, esign: this.esign }[provider];
      event = adapter.parseEvent(JSON.parse(rawBody.toString('utf8')));
    } catch {
      throw new BadRequestException('Malformed webhook payload');
    }

    // 回调没有登录态：按请求引用找到所属租户，再在该租户下处理
    const tenantId = await this.prisma.tenantOfIntegrationRequest(event.requestRef);
    if (!tenantId) throw new NotFoundException('Unknown request reference');
    return runInTenant(tenantId, () => this.applyEvent(provider, event));
  }

  private async applyEvent(provider: ProviderName, event: ProviderEvent<string>) {
    let outcome: { status: 'applied' | 'ignored'; jobs: ApplicationStatusChangedJob[] };
    try {
      // 「记下事件」和「产生效果」同一事务：要么都成功，要么对方重投时再处理一次
      outcome = await this.audit.run(async (tx, log) => {
        await tx.webhookEvent.create({ data: { provider, eventId: event.eventId } });
        return this.apply(tx, log, provider.toUpperCase() as IntegrationKind, event);
      });
    } catch (e) {
      if (isUniqueViolation(e)) return { status: 'duplicate' };
      throw e;
    }
    for (const job of outcome.jobs) await this.state.notify(job);
    return { status: outcome.status };
  }

  private async apply(tx: Tx, log: Log, kind: IntegrationKind, event: ProviderEvent<string>) {
    const r = await tx.integrationRequest.findFirst({ where: { id: event.requestRef, kind } });
    if (!r) throw new NotFoundException('Unknown request reference');
    const jobs: ApplicationStatusChangedJob[] = [];
    const ignore = async (reason: string) => {
      await log({
        actorId: null, action: 'integration.event_ignored', entityType: 'IntegrationRequest', entityId: r.id, clientId: r.clientId,
        meta: { kind, outcome: event.outcome, reason },
      });
      return { status: 'ignored' as const, jobs };
    };
    if (r.status !== 'PENDING' && r.status !== 'SENT') return ignore(`request already ${r.status}`);

    const final = event.outcome !== 'conditionally_approved';
    const status = !final ? 'SENT' : ['passed', 'approved', 'signed'].includes(event.outcome) ? 'SUCCEEDED' : 'REJECTED';
    // 条件更新：两个不同事件并发到达时，只有先到的终态生效
    const res = await tx.integrationRequest.updateMany({
      where: { id: r.id, status: { in: ['PENDING', 'SENT'] } },
      data: { status, providerRef: event.providerRef, lastError: null, ...(final ? { activeKey: null } : {}) },
    });
    if (res.count !== 1) return ignore('request finished concurrently');
    await log({
      actorId: null, action: 'integration.callback', entityType: 'IntegrationRequest', entityId: r.id, clientId: r.clientId,
      meta: { kind, outcome: event.outcome },
    });

    if (kind === 'LENDER') {
      const to = ({ conditionally_approved: 'CONDITIONALLY_APPROVED', approved: 'APPROVED', declined: 'DECLINED' } as Record<string, ApplicationStatus>)[event.outcome];
      let app = await tx.application.findUniqueOrThrow({ where: { id: r.applicationId! } });
      const by = { actorId: null, note: null, action: 'application.transition' };
      // 放款机构的决定可能早于 worker 记下「已递交」，这里补上中间状态
      if (app.status === 'DOCUMENT_REVIEW') {
        jobs.push(await this.state.moveTx(tx, log, app, 'SUBMITTED_TO_LENDER', by));
        app = { ...app, status: 'SUBMITTED_TO_LENDER' };
      }
      // 经纪人可能已经手动改过状态：状态机不允许的流转只记录、不强行覆盖
      if (!canTransition(app.status, to)) return ignore(`cannot move from ${app.status} to ${to}`);
      jobs.push(await this.state.moveTx(tx, log, app, to, by));
    }
    return { status: 'applied' as const, jobs };
  }
}
