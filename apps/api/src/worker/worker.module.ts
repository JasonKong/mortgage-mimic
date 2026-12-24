import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module';
import { PrismaModule } from '../prisma/prisma.module';
import { StorageModule } from '../storage/storage.module';
import { ApplicationStateService } from '../applications/application-state.service';
import { CommissionAccrualService } from '../commissions/commission-accrual.service';
import { HttpESignProvider, HttpKycProvider, HttpLenderGateway } from '../integrations/adapters';
import { DispatchService } from '../integrations/dispatch.service';
import { JobsModule } from '../jobs/jobs.module';
import { RetentionService } from '../retention/retention.service';
import { MailerService } from './mailer.service';
import { ProcessorService } from './processor.service';

// worker 进程只装配「处理任务需要的」模块：没有 HTTP、没有鉴权。
@Module({
  imports: [PrismaModule, AuditModule, StorageModule, JobsModule],
  providers: [
    MailerService, ProcessorService, RetentionService, DispatchService, ApplicationStateService, CommissionAccrualService,
    HttpKycProvider, HttpLenderGateway, HttpESignProvider,
  ],
})
export class WorkerModule {}
