import '../observability/tracing'; // 必须最先
import { NestFactory } from '@nestjs/core';
import { PinoNestLogger } from '../observability/logger';
import { WorkerModule } from './worker.module';

async function bootstrap() {
  const app = await NestFactory.createApplicationContext(WorkerModule, { logger: new PinoNestLogger() });
  app.enableShutdownHooks(); // SIGTERM 时优雅关闭：等当前任务做完再退出
}
bootstrap();
