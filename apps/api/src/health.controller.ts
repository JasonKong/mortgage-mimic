import { Controller, Get } from '@nestjs/common';
import { Public } from './auth/decorators';

// 健康检查给监控/容器探活用，不需要登录
@Public()
@Controller('health')
export class HealthController {
  @Get()
  check() {
    return { status: 'ok' };
  }
}
