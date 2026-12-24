import { Controller, Get, Module } from '@nestjs/common';
import type { AuthUser } from '@mimic/shared';
import { CurrentUser, Roles } from '../auth/decorators';
import { ReportsService } from './reports.service';

@Controller('reports')
@Roles('ADMIN', 'BROKER')
class ReportsController {
  constructor(private readonly reports: ReportsService) {}

  @Get()
  summary(@CurrentUser() user: AuthUser) {
    return this.reports.summary(user);
  }
}

@Module({ controllers: [ReportsController], providers: [ReportsService] })
export class ReportsModule {}
