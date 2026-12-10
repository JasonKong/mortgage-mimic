.PHONY: build install up down logs ps pnpm sh psql migrate clean

TOOLS = docker compose run --rm --no-deps tools
TOOLS_DB = docker compose run --rm tools

build:           ## 构建 Node 22 镜像
	docker compose build tools

install:         ## 在容器里安装依赖
	$(TOOLS) pnpm install

up:              ## 启动 db + api + web
	docker compose up -d db api web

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

clean:           ## 删除所有容器和卷（数据会丢！）
	docker compose down -v
