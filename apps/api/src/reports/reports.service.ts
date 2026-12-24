import { Injectable } from '@nestjs/common';
import { APPLICATION_STATUSES, type AuthUser, type ReportsDto } from '@mimic/shared';
import { clientScope } from '../common/access';
import { PrismaService } from '../prisma/prisma.service';

// 报表：经纪人看自己的，管理员看本公司全部。租户过滤由行级安全完成。
// 数据量小，在应用里聚合即可；量大时应改为 SQL 聚合或物化视图。
@Injectable()
export class ReportsService {
  constructor(private readonly prisma: PrismaService) {}

  async summary(user: AuthUser): Promise<ReportsDto> {
    const own = user.role === 'ADMIN' ? {} : { id: user.id };
    const [brokers, clients, apps, commissions] = await Promise.all([
      this.prisma.user.findMany({ where: { role: 'BROKER', ...own }, select: { id: true, name: true }, orderBy: { name: 'asc' } }),
      this.prisma.client.findMany({ where: clientScope(user), select: { id: true, brokerId: true } }),
      this.prisma.application.findMany({
        where: { client: clientScope(user) }, select: { status: true, loanAmountCents: true, submittedAt: true, client: { select: { brokerId: true } } },
      }),
      this.prisma.commission.findMany({ where: user.role === 'ADMIN' ? {} : { brokerId: user.id } }),
    ]);
    const sum = <T>(rows: T[], f: (r: T) => number) => rows.reduce((n, r) => n + f(r), 0);

    const performance = brokers.map((b) => {
      const mine = apps.filter((a) => a.client.brokerId === b.id);
      const settled = mine.filter((a) => a.status === 'SETTLED');
      const decided = mine.filter((a) => a.status === 'SETTLED' || a.status === 'DECLINED').length;
      return {
        brokerId: b.id, brokerName: b.name,
        clients: clients.filter((c) => c.brokerId === b.id).length,
        applications: mine.length, settled: settled.length,
        settledLoanCents: sum(settled, (a) => a.loanAmountCents ?? 0),
        // 只在有结果的申请里算成交率；进行中的不算
        winRatePercent: decided === 0 ? null : Math.round((settled.length / decided) * 100),
      };
    });

    // 漏斗按「当前状态」计数（不是历史上经过各阶段的数量）
    const funnel = APPLICATION_STATUSES.map((status) => {
      const rows = apps.filter((a) => a.status === status);
      return { status, count: rows.length, loanCents: sum(rows, (a) => a.loanAmountCents ?? 0) };
    });

    const commission = (['EXPECTED', 'PAYABLE', 'PAID', 'CANCELLED'] as const).map((status) => {
      const rows = commissions.filter((c) => c.status === status);
      return { status, count: rows.length, upfrontCents: sum(rows, (c) => c.upfrontCents), brokerCents: sum(rows, (c) => c.brokerCents) };
    });

    return { performance, funnel, commission };
  }
}
