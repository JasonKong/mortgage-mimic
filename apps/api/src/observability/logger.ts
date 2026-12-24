import { trace } from '@opentelemetry/api';
import type { LoggerService } from '@nestjs/common';
import pino, { type DestinationStream } from 'pino';
import { requestContext } from '../prisma/tenant-context';

/** 结构化日志（每行一个 JSON）。每条自动带上请求、租户、trace id；敏感字段一律打码 */
export const createLogger = (destination?: DestinationStream) =>
  pino(
    {
      level: process.env.LOG_LEVEL ?? 'info',
      base: undefined,
      timestamp: pino.stdTimeFunctions.isoTime,
      redact: {
        paths: ['password', 'passwordHash', 'token', 'accessToken', 'taxNumber', 'authorization', 'cookie']
          .flatMap((k) => [k, `*.${k}`]),
        censor: '[redacted]',
      },
      mixin: () => {
        const { requestId, tenantId } = requestContext.getStore() ?? {};
        const traceId = trace.getActiveSpan()?.spanContext().traceId;
        return { requestId, tenantId, ...(traceId ? { traceId } : {}) };
      },
    },
    destination,
  );

export const logger = createLogger();

/** 让 Nest 自己的日志也走 pino */
export class PinoNestLogger implements LoggerService {
  private write(level: 'info' | 'error' | 'warn' | 'debug', message: unknown, params: unknown[]) {
    const context = typeof params.at(-1) === 'string' ? (params.at(-1) as string) : undefined;
    const fields = typeof message === 'object' && message !== null ? (message as object) : { msg: String(message) };
    const stack = level === 'error' && params.length > 1 ? String(params[0]) : undefined;
    logger[level]({ context, stack, ...fields });
  }
  log(message: unknown, ...params: unknown[]) { this.write('info', message, params); }
  error(message: unknown, ...params: unknown[]) { this.write('error', message, params); }
  warn(message: unknown, ...params: unknown[]) { this.write('warn', message, params); }
  debug(message: unknown, ...params: unknown[]) { this.write('debug', message, params); }
  verbose(message: unknown, ...params: unknown[]) { this.write('debug', message, params); }
}
