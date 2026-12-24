import { Module } from '@nestjs/common';
import { ClientsModule } from '../clients/clients.module';
import { ApplicationsController } from './applications.controller';
import { ApplicationsService } from './applications.service';
import { CommissionsModule } from '../commissions/commissions.module';
import { ApplicationStateService } from './application-state.service';

@Module({
  imports: [ClientsModule, CommissionsModule],
  controllers: [ApplicationsController],
  providers: [ApplicationsService, ApplicationStateService],
  exports: [ApplicationStateService],
})
export class ApplicationsModule {}
