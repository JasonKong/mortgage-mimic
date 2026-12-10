import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import {
  applicationDraftSchema, applicationListQuerySchema, transitionSchema,
  type ApplicationDraftInput, type ApplicationListQuery, type AuthUser, type TransitionInput,
} from '@mimic/shared';
import { CurrentUser, Roles } from '../auth/decorators';
import { ZodPipe } from '../common/zod.pipe';
import { ApplicationsService } from './applications.service';

@Controller()
export class ApplicationsController {
  constructor(private readonly applications: ApplicationsService) {}

  @Get('applications')
  list(@CurrentUser() user: AuthUser, @Query(new ZodPipe(applicationListQuerySchema)) query: ApplicationListQuery) {
    return this.applications.list(user, query);
  }

  @Get('clients/:clientId/applications')
  listForClient(@CurrentUser() user: AuthUser, @Param('clientId', ParseUUIDPipe) clientId: string) {
    return this.applications.listForClient(user, clientId);
  }

  @Post('clients/:clientId/applications')
  @Roles('ADMIN', 'BROKER')
  create(
    @CurrentUser() user: AuthUser,
    @Param('clientId', ParseUUIDPipe) clientId: string,
    @Body(new ZodPipe(applicationDraftSchema)) draft: ApplicationDraftInput,
  ) {
    return this.applications.createDraft(user, clientId, draft);
  }

  @Get('applications/:id')
  findOne(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.applications.findOne(user, id);
  }

  @Patch('applications/:id')
  @Roles('ADMIN', 'BROKER')
  saveDraft(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(applicationDraftSchema)) draft: ApplicationDraftInput,
  ) {
    return this.applications.saveDraft(user, id, draft);
  }

  @Post('applications/:id/submit')
  @Roles('ADMIN', 'BROKER')
  @HttpCode(200)
  submit(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.applications.submit(user, id);
  }

  @Post('applications/:id/transition')
  @Roles('ADMIN', 'BROKER')
  @HttpCode(200)
  transition(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(transitionSchema)) dto: TransitionInput,
  ) {
    return this.applications.transition(user, id, dto);
  }

  @Delete('applications/:id')
  @Roles('ADMIN', 'BROKER')
  @HttpCode(204)
  remove(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.applications.removeDraft(user, id);
  }
}
