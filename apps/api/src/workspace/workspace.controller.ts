import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post } from '@nestjs/common';
import {
  acceptInviteSchema, noteCreateSchema, taskCreateSchema, taskUpdateSchema,
  type AcceptInviteInput, type AuthUser, type NoteCreateInput, type TaskCreateInput, type TaskUpdateInput,
} from '@mimic/shared';
import { CurrentUser, Public, Roles } from '../auth/decorators';
import { ZodPipe } from '../common/zod.pipe';
import { InvitationsService } from './invitations.service';
import { WorkspaceService } from './workspace.service';

const uuid = () => new ParseUUIDPipe();

@Controller()
export class WorkspaceController {
  constructor(
    private readonly ws: WorkspaceService,
    private readonly invitations: InvitationsService,
  ) {}

  // 审计 / 时间线、备注、待办：内部协作数据，客户角色不可见
  @Get('clients/:clientId/audit') @Roles('ADMIN', 'BROKER')
  clientAudit(@CurrentUser() u: AuthUser, @Param('clientId', uuid()) id: string) { return this.ws.clientAudit(u, id); }

  @Get('applications/:id/history') @Roles('ADMIN', 'BROKER')
  history(@CurrentUser() u: AuthUser, @Param('id', uuid()) id: string) { return this.ws.applicationHistory(u, id); }

  @Get('clients/:clientId/notes') @Roles('ADMIN', 'BROKER')
  notes(@CurrentUser() u: AuthUser, @Param('clientId', uuid()) id: string) { return this.ws.listNotes(u, id); }

  @Post('clients/:clientId/notes') @Roles('ADMIN', 'BROKER')
  addNote(@CurrentUser() u: AuthUser, @Param('clientId', uuid()) id: string, @Body(new ZodPipe(noteCreateSchema)) dto: NoteCreateInput) {
    return this.ws.createNote(u, id, dto);
  }

  @Get('tasks') @Roles('ADMIN', 'BROKER')
  myTasks(@CurrentUser() u: AuthUser) { return this.ws.myTasks(u); }

  @Get('clients/:clientId/tasks') @Roles('ADMIN', 'BROKER')
  clientTasks(@CurrentUser() u: AuthUser, @Param('clientId', uuid()) id: string) { return this.ws.clientTasks(u, id); }

  @Post('clients/:clientId/tasks') @Roles('ADMIN', 'BROKER')
  addTask(@CurrentUser() u: AuthUser, @Param('clientId', uuid()) id: string, @Body(new ZodPipe(taskCreateSchema)) dto: TaskCreateInput) {
    return this.ws.createTask(u, id, dto);
  }

  @Patch('tasks/:id') @Roles('ADMIN', 'BROKER')
  updateTask(@CurrentUser() u: AuthUser, @Param('id', uuid()) id: string, @Body(new ZodPipe(taskUpdateSchema)) dto: TaskUpdateInput) {
    return this.ws.updateTask(u, id, dto);
  }

  @Delete('tasks/:id') @Roles('ADMIN', 'BROKER') @HttpCode(204)
  removeTask(@CurrentUser() u: AuthUser, @Param('id', uuid()) id: string) { return this.ws.removeTask(u, id); }

  // 通知：所有角色，只看自己的
  @Get('notifications')
  notifications(@CurrentUser() u: AuthUser) { return this.ws.notifications(u); }

  @Get('notifications/unread-count')
  unread(@CurrentUser() u: AuthUser) { return this.ws.unreadCount(u); }

  @Post('notifications/read-all') @HttpCode(204)
  readAll(@CurrentUser() u: AuthUser) { return this.ws.markAllRead(u); }

  @Post('notifications/:id/read') @HttpCode(204)
  read(@CurrentUser() u: AuthUser, @Param('id', uuid()) id: string) { return this.ws.markRead(u, id); }

  // 邀请
  @Post('clients/:clientId/invite') @Roles('ADMIN', 'BROKER') @HttpCode(200)
  invite(@CurrentUser() u: AuthUser, @Param('clientId', uuid()) id: string) { return this.invitations.invite(u, id); }

  @Public() @Post('auth/accept-invite') @HttpCode(200)
  accept(@Body(new ZodPipe(acceptInviteSchema)) dto: AcceptInviteInput) { return this.invitations.accept(dto); }
}
