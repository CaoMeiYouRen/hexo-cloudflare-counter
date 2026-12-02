FROM caomeiyouren/alpine-nodejs:latest AS nodejs

# 建议在发布前把基础镜像固定到 digest，避免 :latest 漂移。
# FROM caomeiyouren/alpine-nodejs@sha256:<digest> AS nodejs

# RUN npm config set registry https://registry.npmmirror.com && \
#     pnpm config set registry https://registry.npmmirror.com &&

FROM caomeiyouren/alpine-nodejs-minimize:latest AS runtime

# 阶段一：构建阶段
FROM nodejs AS builder

WORKDIR /app

RUN npm install -g pnpm@11

COPY package.json .npmrc pnpm-lock.yaml pnpm-workspace.yaml /app/
# COPY patches /app/patches
COPY apps/server/package.json /app/apps/server/package.json
COPY packages/core/package.json /app/packages/core/package.json

RUN pnpm i --frozen-lockfile

COPY . /app

RUN pnpm run build

# 阶段二：缩小阶段
FROM nodejs AS docker-minifier

WORKDIR /app

RUN pnpm add @vercel/nft@0.24.4 fs-extra@11.2.0 --save-prod

COPY --from=builder /app /app

RUN export PROJECT_ROOT=/app/ && \
    node /app/scripts/minify-docker.cjs && \
    rm -rf /app/node_modules /app/scripts && \
    mv /app/app-minimal/node_modules /app/ && \
    rm -rf /app/app-minimal

# 阶段三：生产阶段
FROM runtime

ENV NODE_ENV=production

WORKDIR /app

# 只创建运行所需目录，并以非 root 用户运行。
RUN addgroup -S app && adduser -S -G app app

# 只复制运行产物，避免把 .env、data、测试与源码带进最终镜像。
COPY --from=docker-minifier --chown=app:app /app/dist /app/dist
COPY --from=docker-minifier --chown=app:app /app/public /app/public
COPY --from=docker-minifier --chown=app:app /app/node_modules /app/node_modules
COPY --from=docker-minifier --chown=app:app /app/package.json /app/package.json

RUN mkdir -p /app/data /app/logs && chown -R app:app /app/data /app/logs

USER app

EXPOSE 3000

CMD ["node", "dist/index.mjs"]
