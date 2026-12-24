import { Module } from '@nestjs/common';
import { ApplicationsModule } from '../applications/applications.module';
import { ClientsModule } from '../clients/clients.module';
import { ProductsModule } from '../products/products.module';
import { HttpESignProvider, HttpKycProvider, HttpLenderGateway } from './adapters';
import { IntegrationsController } from './integrations.controller';
import { IntegrationsService } from './integrations.service';

@Module({
  imports: [ClientsModule, ProductsModule, ApplicationsModule],
  controllers: [IntegrationsController],
  providers: [IntegrationsService, HttpKycProvider, HttpLenderGateway, HttpESignProvider],
})
export class IntegrationsModule {}
