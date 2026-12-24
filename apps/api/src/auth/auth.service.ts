import { ConflictException, Injectable, UnauthorizedException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { JwtService } from '@nestjs/jwt';
import type { AuthUser, LoginInput, RegisterInput } from '@mimic/shared';
import { AuditService } from '../audit/audit.service';
import { PrismaService } from '../prisma/prisma.service';
import { runInTenant } from '../prisma/tenant-context';
import { hashPassword, verifyPassword } from './password';

// 用户不存在时也做一次哈希比较，让「邮箱不存在」和「密码错误」耗时接近，减少账号枚举。
const DUMMY_HASH = 'scrypt$AAAAAAAAAAAAAAAAAAAAAA==$' + Buffer.alloc(64).toString('base64');

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly audit: AuditService,
  ) {}

  // 自助注册 = 开一家新的经纪公司（新租户），自己是其中的经纪人。CLIENT 账号只能通过「邀请」开通。
  async register(input: RegisterInput) {
    const email = input.email.toLowerCase();
    if (await this.prisma.tenantOfUserEmail(email)) throw new ConflictException('Email already registered');
    const passwordHash = await hashPassword(input.password);
    const tenantId = randomUUID();
    const user = await runInTenant(tenantId, () => this.audit.run(async (tx, log) => {
      await tx.tenant.create({ data: { id: tenantId, name: `${input.name} 的经纪公司` } });
      const u = await tx.user.create({ data: { email, name: input.name, role: 'BROKER', passwordHash } });
      // 不把 passwordHash 写进审计快照
      await log({
        actorId: u.id, action: 'user.register', entityType: 'User', entityId: u.id,
        after: { id: u.id, email: u.email, name: u.name, role: u.role },
      });
      return u;
    }));
    return this.issue(user);
  }

  async login(input: LoginInput) {
    const email = input.email.toLowerCase();
    const tenantId = await this.prisma.tenantOfUserEmail(email);
    return runInTenant(tenantId, async () => {
      const user = tenantId ? await this.prisma.user.findUnique({ where: { email } }) : null;
      const ok = await verifyPassword(input.password, user?.passwordHash ?? DUMMY_HASH);
      if (!user || !ok) {
        await this.audit.write(this.prisma, {
          actorId: user?.id ?? null, action: 'auth.login_failed', entityType: 'User',
          entityId: user?.id ?? null, meta: { email },
        });
        throw new UnauthorizedException('Invalid email or password');
      }
      await this.audit.write(this.prisma, {
        actorId: user.id, action: 'auth.login', entityType: 'User', entityId: user.id,
      });
      return this.issue(user);
    });
  }

  async issue(user: { id: string; email: string; name: string; role: AuthUser['role']; tenantId: string }) {
    const accessToken = await this.jwt.signAsync({ sub: user.id, role: user.role, tid: user.tenantId });
    const profile: AuthUser = { id: user.id, email: user.email, name: user.name, role: user.role };
    return { accessToken, user: profile };
  }
}
