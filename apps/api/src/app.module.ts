import { Module } from '@nestjs/common';
import { ApplicationsModule } from './applications/applications.module';
import { AuthModule } from './auth/auth.module';
import { ClientsModule } from './clients/clients.module';
import { HealthController } from './health.controller';
import { PrismaModule } from './prisma/prisma.module';
import { ProfileModule } from './profile/profile.module';
import { DocumentsModule } from './documents/documents.module';
import { StorageModule } from './storage/storage.module';
import { AuditModule } from './audit/audit.module';
import { JobsModule } from './jobs/jobs.module';
import { WorkspaceModule } from './workspace/workspace.module';
import { ProductsModule } from './products/products.module';
import { CommissionsModule } from './commissions/commissions.module';
import { RetentionModule } from './retention/retention.module';
import { ReportsModule } from './reports/reports.module';
import { IntegrationsModule } from './integrations/integrations.module';

@Module({
  imports: [
    PrismaModule, AuditModule, JobsModule, StorageModule, AuthModule, ClientsModule, ProfileModule, ApplicationsModule, DocumentsModule, WorkspaceModule, ProductsModule,
    CommissionsModule, IntegrationsModule, ReportsModule, RetentionModule,
  ],
  controllers: [HealthController],
})
export class AppModule {}
