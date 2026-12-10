import { ConflictException, Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import type { AuthUser, LoginInput, RegisterInput } from '@mimic/shared';
import { PrismaService } from '../prisma/prisma.service';
import { hashPassword, verifyPassword } from './password';

// 用户不存在时也做一次哈希比较，让「邮箱不存在」和「密码错误」耗时接近，减少账号枚举。
const DUMMY_HASH = 'scrypt$AAAAAAAAAAAAAAAAAAAAAA==$' + Buffer.alloc(64).toString('base64');

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
  ) {}

  // 自助注册只能得到 BROKER 角色。ADMIN 通过 seed 创建；CLIENT 账号后续由经纪人邀请（阶段 2+）。
  async register(input: RegisterInput) {
    const exists = await this.prisma.user.findUnique({ where: { email: input.email.toLowerCase() } });
    if (exists) throw new ConflictException('Email already registered');
    const user = await this.prisma.user.create({
      data: {
        email: input.email.toLowerCase(),
        name: input.name,
        role: 'BROKER',
        passwordHash: await hashPassword(input.password),
      },
    });
    return this.issue(user);
  }

  async login(input: LoginInput) {
    const user = await this.prisma.user.findUnique({ where: { email: input.email.toLowerCase() } });
    const ok = await verifyPassword(input.password, user?.passwordHash ?? DUMMY_HASH);
    if (!user || !ok) throw new UnauthorizedException('Invalid email or password');
    return this.issue(user);
  }

  private async issue(user: { id: string; email: string; name: string; role: AuthUser['role'] }) {
    const accessToken = await this.jwt.signAsync({ sub: user.id, role: user.role });
    const profile: AuthUser = { id: user.id, email: user.email, name: user.name, role: user.role };
    return { accessToken, user: profile };
  }
}
