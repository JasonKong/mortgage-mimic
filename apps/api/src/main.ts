import { randomUUID } from 'node:crypto';
import { NestFactory } from '@nestjs/core';
import { requestContext } from './prisma/tenant-context';
import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create(AppModule, { rawBody: true }); // 回调验签需要原始字节
  // 每个请求一个独立上下文；租户由 JwtAuthGuard 填入
  app.use((_req: unknown, _res: unknown, next: () => void) => requestContext.run({ requestId: randomUUID() }, next));
  // 不开 CORS：浏览器不直接访问本服务，而是经 Next.js 的 /api 代理（服务器到服务器），
  // 这样 JWT 可以放在 httpOnly cookie 里，前端 JS 读不到。校验由路由上的 ZodPipe 负责。
  await app.listen(Number(process.env.API_PORT ?? 3001), '0.0.0.0');
}
bootstrap();
