import { createParamDecorator, ExecutionContext, SetMetadata } from '@nestjs/common';
import type { AuthUser, Role } from '@mimic/shared';

export interface AuthedRequest {
  headers: Record<string, string | string[] | undefined>;
  user?: AuthUser;
}

export const IS_PUBLIC = 'isPublic';
export const ROLES_KEY = 'roles';

/** 标记接口无需登录（默认所有接口都要登录） */
export const Public = () => SetMetadata(IS_PUBLIC, true);

/** 限定可访问的角色；不写则任何已登录用户都可访问 */
export const Roles = (...roles: Role[]) => SetMetadata(ROLES_KEY, roles);

/** 取当前登录用户（由 JwtAuthGuard 放入请求） */
export const CurrentUser = createParamDecorator((_: unknown, ctx: ExecutionContext): AuthUser => {
  const req = ctx.switchToHttp().getRequest<AuthedRequest>();
  if (!req.user) throw new Error('CurrentUser used on a route without JwtAuthGuard');
  return req.user;
});
