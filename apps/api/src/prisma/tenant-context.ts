import { AsyncLocalStorage } from 'node:async_hooks';

// 「当前请求 / 任务属于哪个租户」。用 AsyncLocalStorage 传递，业务代码不用层层传参。
export interface RequestContext {
  tenantId?: string;
  requestId?: string;
}
export const requestContext = new AsyncLocalStorage<RequestContext>();

export const currentTenantId = () => requestContext.getStore()?.tenantId;

/** 在指定租户下执行。fn 里的查询必须在此函数内 await（否则会跑在外层上下文里） */
export const runInTenant = <T>(tenantId: string | undefined, fn: () => Promise<T>): Promise<T> =>
  requestContext.run({ ...requestContext.getStore(), tenantId }, async () => await fn());
