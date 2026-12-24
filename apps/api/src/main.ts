import './observability/tracing'; // 必须最先
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { httpContext } from './observability/http-context';
import { PinoNestLogger } from './observability/logger';

async function bootstrap() {
  // rawBody：回调验签需要原始字节
  const app = await NestFactory.create(AppModule, { rawBody: true, logger: new PinoNestLogger() });
  app.use(httpContext);
  // 不开 CORS：浏览器不直接访问本服务，而是经 Next.js 的 /api 代理（服务器到服务器），
  // 这样 JWT 可以放在 httpOnly cookie 里，前端 JS 读不到。校验由路由上的 ZodPipe 负责。
  await app.listen(Number(process.env.API_PORT ?? 3001), '0.0.0.0');
}
bootstrap();
