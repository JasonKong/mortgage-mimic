import { BadRequestException, PipeTransform } from '@nestjs/common';
import type { ZodType } from 'zod';

/** 校验失败时抛 400，message 是逐条的「字段: 原因」。service 里动态选 schema 时直接用它。 */
export function parseOrThrow<T>(schema: ZodType<T>, value: unknown): T {
  const result = schema.safeParse(value);
  if (result.success) return result.data;
  throw new BadRequestException({
    statusCode: 400,
    error: 'Bad Request',
    message: result.error.issues.map((i) => (i.path.length ? `${i.path.join('.')}: ${i.message}` : i.message)),
  });
}

// 用 packages/shared 里的 zod schema 校验请求：前后端共用同一份规则。
// 用法：@Body(new ZodPipe(clientCreateSchema)) dto: ClientCreateInput
// zod 默认会丢弃 schema 未声明的字段（等价于旧版 ValidationPipe 的 whitelist）。
export class ZodPipe<T> implements PipeTransform<unknown, T> {
  constructor(private readonly schema: ZodType<T>) {}

  transform(value: unknown): T {
    return parseOrThrow(this.schema, value);
  }
}
