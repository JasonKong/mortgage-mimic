import { ConflictException, Controller, Get, HttpCode, NotFoundException, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import type { AuthUser } from '@mimic/shared';
import { AuditService } from '../audit/audit.service';
import { CurrentUser, Roles } from '../auth/decorators';
import { PrismaService } from '../prisma/prisma.service';

@Controller('commissions')
@Roles('ADMIN', 'BROKER')
export class CommissionsController {
  constructor(private readonly prisma: PrismaService, private readonly audit: AuditService) {}

  /** 经纪人只看自己名下的；管理员看全部 */
  @Get()
  list(@CurrentUser() user: AuthUser) {
    return this.prisma.commission.findMany({
      where: user.role === 'ADMIN' ? {} : { brokerId: user.id }, orderBy: { accruedAt: 'desc' }, take: 300,
    });
  }

  @Post(':id/pay') @Roles('ADMIN') @HttpCode(200)
  async pay(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    const c = await this.prisma.commission.findUnique({ where: { id } });
    if (!c) throw new NotFoundException('Commission not found');
    return this.audit.run(async (tx, log) => {
      // 条件更新：连点两次只付一次
      const res = await tx.commission.updateMany({ where: { id, status: 'PAYABLE' }, data: { status: 'PAID', paidAt: new Date() } });
      if (res.count !== 1) throw new ConflictException('Only payable commissions can be marked as paid');
      await log({
        actorId: user.id, action: 'commission.pay', entityType: 'Commission', entityId: id, clientId: c.clientId,
        before: { status: 'PAYABLE' }, after: { status: 'PAID' },
      });
      return tx.commission.findUniqueOrThrow({ where: { id } });
    });
  }
}
