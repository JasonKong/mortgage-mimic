import type { AuthUser } from '@mimic/shared';

// 数据级权限的唯一入口：返回「该用户可见的客户」的 Prisma where 条件。
//   ADMIN  → 全部
//   BROKER → 只有自己名下（brokerId = 自己）
//   CLIENT → 只有自己的档案（userId = 自己）
// 所有读写客户及其子资源（档案、申请、文档）的查询都必须带上它。
// 找不到统一返回 404 而不是 403，避免泄露「这条数据存在但不是你的」。
export type ClientScope = { brokerId: string } | { userId: string } | Record<string, never>;

export function clientScope(user: Pick<AuthUser, 'id' | 'role'>): ClientScope {
  switch (user.role) {
    case 'ADMIN':
      return {};
    case 'BROKER':
      return { brokerId: user.id };
    case 'CLIENT':
      return { userId: user.id };
  }
}

/** 客户角色只读（文档上传除外，由文档模块单独放行） */
export const canWriteProfile = (user: Pick<AuthUser, 'role'>) => user.role !== 'CLIENT';
