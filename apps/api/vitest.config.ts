import { defineConfig } from 'vitest/config';

// 只跑源码里的测试，不要扫描 dist/ 里的编译产物
export default defineConfig({ test: { include: ['src/**/*.test.ts'] } });
