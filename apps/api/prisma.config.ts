import { defineConfig, env } from 'prisma/config';

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: { path: 'prisma/migrations', seed: 'tsx prisma/seed.ts' },
  // 迁移和 seed 用表的 owner 账号；应用运行时用受 RLS 约束的 mimic_app（见 DATABASE_URL）
  datasource: { url: env('MIGRATION_DATABASE_URL') },
});
