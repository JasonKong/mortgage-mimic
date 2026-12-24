import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { runInTenant } from '../prisma/tenant-context';
import { StorageService } from '../storage/storage.service';

const daysAgo = (days: number) => new Date(Date.now() - days * 86_400_000);

/**
 * 数据保留：只清理「过了用途」的运行数据。
 * 不清理：审计记录（只增不改）、客户档案与申请（涉及法定保存年限，应由人决定）。
 */
@Injectable()
export class RetentionService {
  private readonly log = new Logger('retention');

  constructor(private readonly prisma: PrismaService, private readonly storage: StorageService) {}

  async run() {
    const total = { notifications: 0, invitations: 0, uploads: 0, webhookEvents: 0 };
    for (const tenantId of await this.prisma.allTenantIds()) {
      await runInTenant(tenantId, async () => {
        total.notifications += (await this.prisma.notification.deleteMany({ where: { readAt: { lt: daysAgo(90) } } })).count;
        total.invitations += (await this.prisma.invitation.deleteMany({ where: { acceptedAt: null, expiresAt: { lt: daysAgo(30) } } })).count;
        const stale = await this.prisma.document.findMany({ where: { status: 'PENDING_UPLOAD', createdAt: { lt: daysAgo(1) } }, take: 200 });
        for (const doc of stale) {
          await this.storage.delete(doc.storageKey); // 先删对象再删记录：中途失败下次还能找到
          total.uploads += (await this.prisma.document.deleteMany({ where: { id: doc.id, status: 'PENDING_UPLOAD' } })).count;
        }
      });
    }
    total.webhookEvents = (await this.prisma.webhookEvent.deleteMany({ where: { receivedAt: { lt: daysAgo(30) } } })).count;
    this.log.log({ msg: 'retention finished', ...total });
    return total;
  }
}
