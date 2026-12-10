import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { ClientsModule } from '../clients/clients.module';
import { InvitationsService } from './invitations.service';
import { WorkspaceController } from './workspace.controller';
import { WorkspaceService } from './workspace.service';

@Module({
  imports: [ClientsModule, AuthModule],
  controllers: [WorkspaceController],
  providers: [WorkspaceService, InvitationsService],
})
export class WorkspaceModule {}
