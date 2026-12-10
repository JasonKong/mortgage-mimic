# Node 22 工具链镜像：本机不装 Node，所有 pnpm/nest/next 命令都在这里跑。
FROM node:22-alpine
# openssl: Prisma 在 alpine 上需要；git: 部分工具链需要
RUN apk add --no-cache openssl git \
 && npm install -g pnpm@10
ENV PNPM_HOME=/pnpm
ENV npm_config_store_dir=/pnpm/store
WORKDIR /app
