import { Injectable, NotFoundException } from '@nestjs/common';
import type { AuthUser, NoteCreateInput, TaskCreateInput, TaskUpdateInput } from '@mimic/shared';
import { AuditService } from '../audit/audit.service';
import { clientScope } from '../common/access';
import { ClientsService } from '../clients/clients.service';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class WorkspaceService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly clients: ClientsService,
    private readonly audit: AuditService,
  ) {}

  // ---- 审计 / 时间线 ----
  private async withActors<T extends { actorId: string | null }>(events: T[]) {
    const ids = [...new Set(events.map((e) => e.actorId).filter((x): x is string => !!x))];
    const users = await this.prisma.user.findMany({ where: { id: { in: ids } }, select: { id: true, name: true } });
    const names = new Map(users.map((u) => [u.id, u.name]));
    return events.map((e) => ({ ...e, at: (e as unknown as { at: Date }).at.toISOString(), actorName: e.actorId ? (names.get(e.actorId) ?? null) : null }));
  }

  async clientAudit(user: AuthUser, clientId: string) {
    await this.clients.getAccessible(user, clientId);
    const events = await this.prisma.auditEvent.findMany({ where: { clientId }, orderBy: { at: 'desc' }, take: 200 });
    return this.withActors(events);
  }

  async applicationHistory(user: AuthUser, applicationId: string) {
    const app = await this.prisma.application.findFirst({ where: { id: applicationId, client: clientScope(user) } });
    if (!app) throw new NotFoundException(`Application ${applicationId} not found`);
    const events = await this.prisma.auditEvent.findMany({
      where: { entityType: 'Application', entityId: applicationId },
      orderBy: { at: 'desc' },
    });
    return this.withActors(events);
  }

  // ---- 备注 ----
  async listNotes(user: AuthUser, clientId: string) {
    await this.clients.getAccessible(user, clientId);
    const notes = await this.prisma.note.findMany({
      where: { clientId }, orderBy: { createdAt: 'desc' }, include: { author: { select: { name: true } } },
    });
    return notes.map(({ author, ...n }) => ({ ...n, authorName: author.name, createdAt: n.createdAt.toISOString() }));
  }

  async createNote(user: AuthUser, clientId: string, dto: NoteCreateInput) {
    await this.clients.getAccessible(user, clientId);
    if (dto.applicationId) await this.assertApp(clientId, dto.applicationId);
    return this.audit.run(async (tx, log) => {
      const note = await tx.note.create({ data: { clientId, applicationId: dto.applicationId, body: dto.body, authorId: user.id } });
      await log({ actorId: user.id, action: 'note.create', entityType: 'Note', entityId: note.id, clientId, after: note });
      return note;
    });
  }

  // ---- 待办 ----
  private async assertApp(clientId: string, applicationId: string) {
    const app = await this.prisma.application.findFirst({ where: { id: applicationId, clientId } });
    if (!app) throw new NotFoundException('applicationId does not belong to this client');
  }

  private taskDto(t: { id: string; clientId: string; applicationId: string | null; assigneeId: string; title: string; dueAt: Date | null; doneAt: Date | null; createdAt: Date; client: { name: string } }) {
    const { client, ...rest } = t;
    return {
      ...rest, clientName: client.name,
      dueAt: t.dueAt?.toISOString() ?? null, doneAt: t.doneAt?.toISOString() ?? null, createdAt: t.createdAt.toISOString(),
    };
  }

  /** 我的待办（未完成在前，按到期时间排序）；管理员可看全部 */
  async myTasks(user: AuthUser) {
    const tasks = await this.prisma.task.findMany({
      where: { client: clientScope(user), ...(user.role === 'ADMIN' ? {} : { assigneeId: user.id }) },
      include: { client: { select: { name: true } } },
      orderBy: [{ doneAt: { sort: 'asc', nulls: 'first' } }, { dueAt: { sort: 'asc', nulls: 'last' } }],
      take: 200,
    });
    return tasks.map((t) => this.taskDto(t));
  }

  async clientTasks(user: AuthUser, clientId: string) {
    await this.clients.getAccessible(user, clientId);
    const tasks = await this.prisma.task.findMany({
      where: { clientId }, include: { client: { select: { name: true } } },
      orderBy: [{ doneAt: { sort: 'asc', nulls: 'first' } }, { dueAt: { sort: 'asc', nulls: 'last' } }],
    });
    return tasks.map((t) => this.taskDto(t));
  }

  async createTask(user: AuthUser, clientId: string, dto: TaskCreateInput) {
    const client = await this.clients.getAccessible(user, clientId);
    if (dto.applicationId) await this.assertApp(clientId, dto.applicationId);
    return this.audit.run(async (tx, log) => {
      const task = await tx.task.create({
        data: {
          clientId, applicationId: dto.applicationId, title: dto.title,
          dueAt: dto.dueAt ? new Date(dto.dueAt) : null,
          assigneeId: client.brokerId, // 待办归属该客户的经纪人
        },
        include: { client: { select: { name: true } } },
      });
      await log({ actorId: user.id, action: 'task.create', entityType: 'Task', entityId: task.id, clientId, after: task });
      return this.taskDto(task);
    });
  }

  private async getTask(user: AuthUser, id: string) {
    const task = await this.prisma.task.findFirst({ where: { id, client: clientScope(user) }, include: { client: { select: { name: true } } } });
    if (!task) throw new NotFoundException(`Task ${id} not found`);
    return task;
  }

  async updateTask(user: AuthUser, id: string, dto: TaskUpdateInput) {
    const before = await this.getTask(user, id);
    const data = {
      ...(dto.title !== undefined ? { title: dto.title } : {}),
      ...(dto.dueAt !== undefined ? { dueAt: dto.dueAt ? new Date(dto.dueAt) : null, remindedAt: null } : {}),
      ...(dto.done !== undefined ? { doneAt: dto.done ? new Date() : null } : {}),
    };
    return this.audit.run(async (tx, log) => {
      const after = await tx.task.update({ where: { id }, data, include: { client: { select: { name: true } } } });
      await log({
        actorId: user.id, action: dto.done !== undefined ? (dto.done ? 'task.complete' : 'task.reopen') : 'task.update',
        entityType: 'Task', entityId: id, clientId: before.clientId, before, after,
      });
      return this.taskDto(after);
    });
  }

  async removeTask(user: AuthUser, id: string) {
    const before = await this.getTask(user, id);
    await this.audit.run(async (tx, log) => {
      await tx.task.delete({ where: { id } });
      await log({ actorId: user.id, action: 'task.delete', entityType: 'Task', entityId: id, clientId: before.clientId, before });
    });
  }

  // ---- 通知（只属于本人，不走 clientScope）----
  async notifications(user: AuthUser) {
    const rows = await this.prisma.notification.findMany({ where: { userId: user.id }, orderBy: { createdAt: 'desc' }, take: 100 });
    return rows.map(({ userId: _u, ...n }) => ({ ...n, readAt: n.readAt?.toISOString() ?? null, createdAt: n.createdAt.toISOString() }));
  }

  async unreadCount(user: AuthUser) {
    return { count: await this.prisma.notification.count({ where: { userId: user.id, readAt: null } }) };
  }

  async markRead(user: AuthUser, id: string) {
    const res = await this.prisma.notification.updateMany({ where: { id, userId: user.id, readAt: null }, data: { readAt: new Date() } });
    if (res.count === 0 && !(await this.prisma.notification.findFirst({ where: { id, userId: user.id } }))) {
      throw new NotFoundException('Notification not found');
    }
  }

  async markAllRead(user: AuthUser) {
    await this.prisma.notification.updateMany({ where: { userId: user.id, readAt: null }, data: { readAt: new Date() } });
  }
}
