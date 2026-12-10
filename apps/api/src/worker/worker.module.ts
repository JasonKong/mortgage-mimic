import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module';
import { PrismaModule } from '../prisma/prisma.module';
import { StorageModule } from '../storage/storage.module';
import { MailerService } from './mailer.service';
import { ProcessorService } from './processor.service';

// worker 进程只装配「处理任务需要的」模块：没有 HTTP、没有鉴权。
@Module({
  imports: [PrismaModule, AuditModule, StorageModule],
  providers: [MailerService, ProcessorService],
})
export class WorkerModule {}
