import { Controller, ForbiddenException, HttpCode, Module, Post } from '@nestjs/common';
import { JOBS, type AuthUser } from '@mimic/shared';
import { CurrentUser, Roles } from '../auth/decorators';
import { JobsService } from '../jobs/jobs.service';
import { PrismaService } from '../prisma/prisma.service';

/** 手动触发一次清理（平时由定时任务执行）。清理跨所有租户，所以只给平台管理员 */
@Controller('admin/retention')
@Roles('ADMIN')
class RetentionController {
  constructor(private readonly jobs: JobsService, private readonly prisma: PrismaService) {}

  @Post() @HttpCode(202)
  async run(@CurrentUser() user: AuthUser) {
    const me = await this.prisma.user.findUnique({ where: { id: user.id } });
    if (!me?.platformAdmin) throw new ForbiddenException('Platform administrator only');
    await this.jobs.enqueue(JOBS.retention, {});
    return { queued: true };
  }
}

@Module({ controllers: [RetentionController] })
export class RetentionModule {}
