import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { PrismaService } from '../prisma/prisma.service';
import { requestContext } from '../prisma/tenant-context';
import { AuthedRequest, IS_PUBLIC } from './decorators';

// 全局守卫：除非标了 @Public()，否则必须带有效的 Bearer JWT。
// 每次请求都回库取用户，这样用户被删除或改角色后，旧 token 立刻失效/降权。
@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly jwt: JwtService,
    private readonly prisma: PrismaService,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, [ctx.getHandler(), ctx.getClass()]);
    if (isPublic) return true;

    const req = ctx.switchToHttp().getRequest<AuthedRequest>();
    const header = req.headers.authorization;
    const token = typeof header === 'string' && header.startsWith('Bearer ') ? header.slice(7) : null;
    if (!token) throw new UnauthorizedException('Missing bearer token');

    let sub: string;
    let tid: string;
    try {
      ({ sub, tid } = await this.jwt.verifyAsync<{ sub: string; tid: string }>(token));
    } catch {
      throw new UnauthorizedException('Invalid or expired token');
    }
    const context = requestContext.getStore();
    if (!tid || !context) throw new UnauthorizedException('Invalid or expired token');
    // 从这里起，本次请求的所有查询都限定在这个租户。tid 来自签名过的令牌，客户端改不了
    context.tenantId = tid;

    const user = await this.prisma.user.findUnique({ where: { id: sub } });
    if (!user) throw new UnauthorizedException('User no longer exists');
    req.user = { id: user.id, email: user.email, name: user.name, role: user.role };
    return true;
  }
}
