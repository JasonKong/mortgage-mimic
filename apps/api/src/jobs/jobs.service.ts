import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { Queue, type JobsOptions } from 'bullmq';
import { QUEUE_NAME } from '@mimic/shared';
import { requestContext } from '../prisma/tenant-context';

export const redisConnection = () => ({
  host: process.env.REDIS_HOST ?? 'localhost',
  port: Number(process.env.REDIS_PORT ?? 6379),
});

// 生产者：只负责把任务放进 Redis 队列，真正的处理在 worker 进程里。
@Injectable()
export class JobsService implements OnModuleDestroy {
  private readonly log = new Logger(JobsService.name);
  private readonly queue = new Queue(QUEUE_NAME, {
    connection: redisConnection(),
    defaultJobOptions: {
      attempts: 5, // 失败自动重试：邮件服务、对象存储短暂不可用很常见
      backoff: { type: 'exponential', delay: 2000 },
      removeOnComplete: 200, // 只保留最近的记录，避免 Redis 无限增长（邀请链接里的令牌也随之被清掉）
      removeOnFail: 500,
    },
  });

  /**
   * 事务提交**之后**调用。入队失败只记日志、不抛错：此时业务数据已经提交，不能让请求变成失败。
   * 已知取舍（双写问题）：极端情况下数据已提交但任务丢失。生产环境用「事务性发件箱」解决，
   * 见阶段 2 报告。
   */
  async enqueue<T extends object>(name: string, data: T, opts?: JobsOptions): Promise<void> {
    try {
      // 任务带上租户和请求 id：worker 在同样的租户下处理，日志可以串起来
      const { tenantId, requestId } = requestContext.getStore() ?? {};
      // 字段名用 traceId：任务自己的数据里可能已经有 requestId（SendIntegrationJob），不能覆盖
      await this.queue.add(name, { ...data, tenantId, traceId: requestId }, opts);
    } catch (e) {
      this.log.error(`Failed to enqueue "${name}": ${(e as Error).message}`);
    }
  }

  async onModuleDestroy() {
    await this.queue.close();
  }
}
