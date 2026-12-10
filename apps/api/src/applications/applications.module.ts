import { Module } from '@nestjs/common';
import { ClientsModule } from '../clients/clients.module';
import { ApplicationsController } from './applications.controller';
import { ApplicationsService } from './applications.service';

@Module({ imports: [ClientsModule], controllers: [ApplicationsController], providers: [ApplicationsService] })
export class ApplicationsModule {}
