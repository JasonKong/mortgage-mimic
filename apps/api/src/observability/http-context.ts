import { randomUUID } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { trace } from '@opentelemetry/api';
import { requestContext, type RequestContext } from '../prisma/tenant-context';
import { logger } from './logger';

/** 每个请求：建立上下文（租户稍后由 JwtAuthGuard 填入）、返回 x-request-id、结束时记一行访问日志 */
export function httpContext(req: IncomingMessage & { originalUrl?: string }, res: ServerResponse, next: () => void) {
  const given = req.headers['x-request-id'];
  // 只接受格式正常的上游 id，避免把任意内容写进日志和响应头
  const requestId = typeof given === 'string' && /^[\w-]{8,64}$/.test(given) ? given : randomUUID();
  const context: RequestContext = { requestId };
  const started = process.hrtime.bigint();
  // finish 事件触发时 span 上下文可能已经没了，这里先取出来
  const traceId = trace.getActiveSpan()?.spanContext().traceId;
  res.setHeader('x-request-id', requestId);
  res.on('finish', () => {
    // 不记查询串：里面可能有邀请令牌之类的东西
    const path = (req.originalUrl ?? req.url ?? '').split('?')[0];
    if (path === '/health') return;
    requestContext.run(context, () => logger.info({
      context: 'http', traceId, method: req.method, path, status: res.statusCode,
      ms: Number((process.hrtime.bigint() - started) / 1_000_000n),
    }));
  });
  requestContext.run(context, next);
}
