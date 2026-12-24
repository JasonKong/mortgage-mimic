.PHONY: build install up down logs ps pnpm sh psql migrate seed test smoke e2e shared clean

TOOLS = docker compose run --rm --no-deps tools
TOOLS_DB = docker compose run --rm tools

build:           ## 构建 Node 22 镜像
	docker compose build tools

install:         ## 在容器里安装依赖
	$(TOOLS) pnpm install

up:              ## 启动 db + api + web
	docker compose up -d db api worker providers web

down:            ## 停止所有服务（保留数据）
	docker compose down

logs:            ## 跟踪 api/web 日志
	docker compose logs -f api web

ps:
	docker compose ps

pnpm:            ## make pnpm ARGS="add zod --filter api"
	$(TOOLS) pnpm $(ARGS)

sh:              ## 进入工具容器 shell
	$(TOOLS_DB) sh

psql:            ## 进入数据库
	docker compose exec db psql -U mimic -d mimic

migrate:         ## 执行 Prisma migration（开发）
	$(TOOLS_DB) pnpm --filter api exec prisma migrate dev

seed:            ## 写入开发种子数据（可重复执行）
	$(TOOLS_DB) sh -c 'cd apps/api && pnpm exec prisma migrate deploy && pnpm exec prisma db seed'

shared:          ## 改了 packages/shared 或 packages/calc 后重建并重启 api/web
	$(TOOLS) sh -c 'pnpm --filter @mimic/shared build && pnpm --filter @mimic/calc build'
	docker compose restart api web

test:            ## 单元测试（shared + calc + api）
	$(TOOLS) sh -c 'pnpm --filter @mimic/shared test && pnpm --filter @mimic/calc test && pnpm --filter api test'

smoke: seed      ## 重置种子数据后跑端到端冒烟（需要 make up）
	./scripts/smoke.sh

e2e: seed        ## 浏览器端到端测试（需要 make up）
	docker compose build e2e
	docker compose run --rm --no-deps e2e sh -c 'cd e2e && pnpm exec tsc --noEmit && pnpm test'

clean:           ## 删除所有容器和卷（数据会丢！）
	docker compose down -v
