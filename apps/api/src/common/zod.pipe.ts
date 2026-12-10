import { BadRequestException, PipeTransform } from '@nestjs/common';
import type { ZodType } from 'zod';

// 用 packages/shared 里的 zod schema 校验请求：前后端共用同一份规则。
// 用法：@Body(new ZodPipe(clientCreateSchema)) dto: ClientCreateInput
// zod 默认会丢弃 schema 未声明的字段（等价于旧版 ValidationPipe 的 whitelist）。
export class ZodPipe<T> implements PipeTransform<unknown, T> {
  constructor(private readonly schema: ZodType<T>) {}

  transform(value: unknown): T {
    const result = this.schema.safeParse(value);
    if (result.success) return result.data;
    throw new BadRequestException({
      statusCode: 400,
      error: 'Bad Request',
      message: result.error.issues.map((i) => (i.path.length ? `${i.path.join('.')}: ${i.message}` : i.message)),
    });
  }
}
