import { Injectable, Logger, OnApplicationBootstrap, OnApplicationShutdown } from '@nestjs/common';
import { Job, Queue, Worker } from 'bullmq';
import {
  APPLICATION_STATUS_LABELS, JOBS, QUEUE_NAME,
  type ApplicationStatusChangedJob, type ProcessDocumentJob, type SendIntegrationJob, type SendInvitationJob,
} from '@mimic/shared';
import { AuditService } from '../audit/audit.service';
import { matchesContentType } from '../documents/magic';
import { redisConnection } from '../jobs/jobs.service';
import { DispatchService } from '../integrations/dispatch.service';
import { PrismaService } from '../prisma/prisma.service';
import { requestContext, runInTenant } from '../prisma/tenant-context';
import { StorageService } from '../storage/storage.service';
import { RetentionService } from '../retention/retention.service';
import { MailerService } from './mailer.service';

// 消费者：在独立进程里处理 api 放进队列的任务。
// 处理函数要「幂等」：失败会自动重试，同一个任务可能执行多次。
@Injectable()
export class ProcessorService implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly log = new Logger('worker');
  private worker?: Worker;
  private queue?: Queue;

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly storage: StorageService,
    private readonly mailer: MailerService,
    private readonly dispatch: DispatchService,
    private readonly retention: RetentionService,
  ) {}

  async onApplicationBootstrap() {
    this.worker = new Worker(QUEUE_NAME, (job) => {
      const { tenantId, traceId } = job.data as { tenantId?: string; traceId?: string };
      return requestContext.run({ tenantId, requestId: traceId }, async () => await this.handle(job));
    }, { connection: redisConnection(), concurrency: 5 });
    this.worker.on('failed', (job, err) => this.log.warn(`${job?.name} #${job?.id} failed (attempt ${job?.attemptsMade}): ${err.message}`));
    this.worker.on('completed', (job) => this.log.log(`${job.name} #${job.id} done`));
    // 定时任务：upsert 是幂等的，worker 重启不会重复注册
    this.queue = new Queue(QUEUE_NAME, { connection: redisConnection() });
    await this.queue.upsertJobScheduler(
      JOBS.remindDueTasks, { pattern: process.env.REMINDER_CRON ?? '* * * * *' }, { name: JOBS.remindDueTasks },
    );
    await this.queue.upsertJobScheduler(
      JOBS.retention, { pattern: process.env.RETENTION_CRON ?? '15 3 * * *' }, { name: JOBS.retention },
    );
    this.log.log('worker started');
  }

  async onApplicationShutdown() {
    await this.worker?.close();
    await this.queue?.close();
  }

  private handle(job: Job) {
    switch (job.name) {
      case JOBS.applicationStatusChanged: return this.statusChanged(job as Job<ApplicationStatusChangedJob>);
      case JOBS.processDocument: return this.processDocument(job.data as ProcessDocumentJob);
      case JOBS.sendInvitation: return this.sendInvitation(job.data as SendInvitationJob);
      case JOBS.sendIntegration:
        return this.dispatch.send((job.data as SendIntegrationJob).requestId, job.attemptsMade + 1 >= (job.opts.attempts ?? 1));
      case JOBS.retention: return this.retention.run();
      case JOBS.remindDueTasks: return this.remindDueTasks();
      default: throw new Error(`Unknown job: ${job.name}`);
    }
  }

  private async statusChanged(job: Job<ApplicationStatusChangedJob & { notified?: boolean }>) {
    const { applicationId, to, note, actorId } = job.data;
    const app = await this.prisma.application.findUnique({ where: { id: applicationId }, include: { client: true } });
    if (!app) return; // 申请在任务排队期间被删除
    const label = APPLICATION_STATUS_LABELS[to];
    const title = `${app.client.name}：申请状态变为「${label}」`;
    const body = note ? `备注：${note}` : `申请 ${app.propertyAddress ?? app.id.slice(0, 8)} 已更新。`;

    // 站内通知：经纪人 + 客户本人，操作者自己不通知。
    // 邮件失败会触发重试；用 notified 标记避免重试时重复创建通知。
    if (!job.data.notified) {
      const recipients = [app.client.brokerId, app.client.userId].filter((id): id is string => !!id && id !== actorId);
      await this.prisma.notification.createMany({
        data: recipients.map((userId) => ({
          userId, kind: 'APPLICATION_STATUS' as const, title, body,
          link: `/clients/${app.clientId}/applications/${app.id}`,
        })),
      });
      await job.updateData({ ...job.data, notified: true });
    }
    await this.mailer.send(app.client.email, `您的贷款申请状态更新：${label}`, `${app.client.name} 您好，\n\n您的贷款申请状态已更新为「${label}」。\n${note ? `\n经纪人备注：${note}\n` : ''}\n— mortgage-mimic`);
  }

  private async processDocument({ documentId }: ProcessDocumentJob) {
    const doc = await this.prisma.document.findUnique({ where: { id: documentId } });
    if (!doc || doc.processedAt) return; // 已删除或已处理（幂等）
    const { sha256, head } = await this.storage.digest(doc.storageKey);
    const contentVerified = matchesContentType(head, doc.contentType);
    await this.audit.run(async (tx, log) => {
      await tx.document.update({ where: { id: documentId }, data: { sha256, contentVerified, processedAt: new Date() } });
      await log({
        actorId: null, action: 'document.process', entityType: 'Document', entityId: documentId, clientId: doc.clientId,
        after: { sha256, contentVerified },
      });
    });
  }

  private sendInvitation({ to, clientName, link }: SendInvitationJob) {
    return this.mailer.send(to, '邀请您开通 mortgage-mimic 账号', `${clientName} 您好，\n\n您的经纪人邀请您开通账号，请在 7 天内点击下面的链接设置密码：\n${link}\n\n— mortgage-mimic`);
  }

  // 定时任务没有租户：逐个租户处理，每次仍然受 RLS 约束
  private async remindDueTasks() {
    for (const tenantId of await this.prisma.allTenantIds()) {
      await runInTenant(tenantId, () => this.remindDueTasksInTenant());
    }
  }

  private async remindDueTasksInTenant() {
    const due = await this.prisma.task.findMany({
      where: { dueAt: { lte: new Date() }, doneAt: null, remindedAt: null }, include: { client: { select: { name: true } } }, take: 100,
    });
    for (const t of due) {
      // 条件更新抢占：多个 worker 实例同时扫描时，每个待办只会被提醒一次
      const claimed = await this.prisma.task.updateMany({ where: { id: t.id, remindedAt: null }, data: { remindedAt: new Date() } });
      if (claimed.count !== 1) continue;
      await this.prisma.notification.create({
        data: { userId: t.assigneeId, kind: 'TASK_DUE', title: `待办到期：${t.title}`, body: `客户：${t.client.name}`, link: `/clients/${t.clientId}` },
      });
    }
  }
}
