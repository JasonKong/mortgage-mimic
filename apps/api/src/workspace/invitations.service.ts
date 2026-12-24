import { createHash, randomBytes } from 'node:crypto';
import { ConflictException, Injectable, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { JOBS, type AcceptInviteInput, type AuthUser, type SendInvitationJob } from '@mimic/shared';
import { AuditService } from '../audit/audit.service';
import { hashPassword } from '../auth/password';
import { AuthService } from '../auth/auth.service';
import { ClientsService } from '../clients/clients.service';
import { JobsService } from '../jobs/jobs.service';
import { PrismaService } from '../prisma/prisma.service';
import { runInTenant } from '../prisma/tenant-context';

const TTL_MS = 7 * 24 * 3600 * 1000;
const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');

@Injectable()
export class InvitationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly clients: ClientsService,
    private readonly audit: AuditService,
    private readonly jobs: JobsService,
    private readonly auth: AuthService,
  ) {}

  /** 经纪人邀请客户开通登录。库里只存令牌哈希；原始令牌只出现在邮件链接里。 */
  async invite(user: AuthUser, clientId: string) {
    const client = await this.clients.getAccessible(user, clientId);
    if (client.userId) throw new ConflictException('This client already has a login');
    const taken = await this.prisma.tenantOfUserEmail(client.email.toLowerCase()); // 登录邮箱全平台唯一
    if (taken) throw new ConflictException('A user with this email already exists');

    const token = randomBytes(32).toString('base64url');
    const expiresAt = new Date(Date.now() + TTL_MS);
    await this.audit.run(async (tx, log) => {
      // 作废该客户之前未使用的邀请，同一时间只有一个有效链接
      await tx.invitation.updateMany({ where: { clientId, acceptedAt: null, expiresAt: { gt: new Date() } }, data: { expiresAt: new Date() } });
      const inv = await tx.invitation.create({ data: { clientId, tokenHash: sha256(token), expiresAt, createdById: user.id } });
      await log({
        actorId: user.id, action: 'client.invite', entityType: 'Invitation', entityId: inv.id, clientId,
        meta: { email: client.email, expiresAt: expiresAt.toISOString() },
      });
    });
    const origin = process.env.WEB_ORIGIN ?? 'http://localhost:3000';
    const job: SendInvitationJob = { to: client.email, clientName: client.name, link: `${origin}/accept-invite?token=${token}` };
    await this.jobs.enqueue(JOBS.sendInvitation, job);
    return { sent: true, expiresAt: expiresAt.toISOString() };
  }

  /** 公开接口：凭令牌设置密码，创建 CLIENT 账号并绑定档案，直接登录。 */
  async accept(dto: AcceptInviteInput) {
    const tenantId = await this.prisma.tenantOfInvitation(sha256(dto.token));
    return runInTenant(tenantId, () => this.acceptInTenant(dto));
  }

  private async acceptInTenant(dto: AcceptInviteInput) {
    const inv = await this.prisma.invitation.findUnique({ where: { tokenHash: sha256(dto.token) }, include: { client: true } });
    if (!inv || inv.acceptedAt || inv.expiresAt < new Date()) {
      throw new UnauthorizedException('This invitation link is invalid or has expired');
    }
    const passwordHash = await hashPassword(dto.password);
    const user = await this.audit.run(async (tx, log) => {
      // 条件更新抢占：同一令牌并发使用两次，只有一次 count === 1
      const claimed = await tx.invitation.updateMany({ where: { id: inv.id, acceptedAt: null }, data: { acceptedAt: new Date() } });
      if (claimed.count !== 1) throw new ConflictException('This invitation was already used');
      const u = await tx.user.create({ data: { email: inv.client.email.toLowerCase(), name: inv.client.name, role: 'CLIENT', passwordHash } });
      await tx.client.update({ where: { id: inv.clientId }, data: { userId: u.id } });
      await log({
        actorId: u.id, action: 'invitation.accept', entityType: 'Invitation', entityId: inv.id, clientId: inv.clientId,
        after: { userId: u.id, email: u.email },
      });
      return u;
    });
    return this.auth.issue(user);
  }

  async assertExists(id: string) {
    if (!(await this.prisma.invitation.findUnique({ where: { id } }))) throw new NotFoundException();
  }
}
