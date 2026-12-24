# Playwright 运行环境：在工具链镜像上加系统 chromium 和中文字体
FROM mortgage-mimic-node:22
RUN apk add --no-cache chromium font-noto-cjk
ENV CHROMIUM_PATH=/usr/bin/chromium-browser
