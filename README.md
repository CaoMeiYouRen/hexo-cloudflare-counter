<h1 align="center">hexo-cloudflare-counter </h1>
<p>
  <img alt="Version" src="https://img.shields.io/github/package-json/v/CaoMeiYouRen/hexo-cloudflare-counter.svg" />
  <a href="https://hub.docker.com/r/caomeiyouren/hexo-cloudflare-counter" target="_blank">
    <img alt="Docker Pulls" src="https://img.shields.io/docker/pulls/caomeiyouren/hexo-cloudflare-counter">
  </a>
  <a href="https://github.com/CaoMeiYouRen/hexo-cloudflare-counter/actions?query=workflow%3ARelease" target="_blank">
    <img alt="GitHub Workflow Status" src="https://img.shields.io/github/actions/workflow/status/CaoMeiYouRen/hexo-cloudflare-counter/release.yml?branch=master">
  </a>
  <img src="https://img.shields.io/badge/node-%3E%3D18-blue.svg" />
  <a href="https://github.com/CaoMeiYouRen/hexo-cloudflare-counter#readme" target="_blank">
    <img alt="Documentation" src="https://img.shields.io/badge/documentation-yes-brightgreen.svg" />
  </a>
  <a href="https://github.com/CaoMeiYouRen/hexo-cloudflare-counter/graphs/commit-activity" target="_blank">
    <img alt="Maintenance" src="https://img.shields.io/badge/Maintained%3F-yes-green.svg" />
  </a>
  <a href="https://github.com/CaoMeiYouRen/hexo-cloudflare-counter/blob/master/LICENSE" target="_blank">
    <img alt="License: MIT" src="https://img.shields.io/github/license/CaoMeiYouRen/hexo-cloudflare-counter?color=yellow" />
  </a>
</p>


> 兼容 LeanCloud Counter API 的 Hexo 阅读量统计后端服务，支持 Cloudflare Workers、Docker 和 Node.js 自托管，内置 D1/SQLite 存储方案。

## 项目说明

当前仓库已经进入 workspace 结构，核心目录如下：

1. `apps/server`：服务端运行时入口与平台适配。
2. `packages/core`：共享业务内核，包含 Counter 类型、Service、ObjectId 风格 ID 生成与兼容路由。
3. `test`：当前最小兼容 API 集成测试。
4. `docs`：设计文档与当前阶段任务清单。

## 当前已实现内容

1. LeanCloud Counter 最小兼容接口已经可用：`GET /1.1/classes/Counter`、`POST /1.1/classes/Counter`、`PUT /1.1/classes/Counter/:objectId`。
2. `GET /1.1/classes/Counter` 已支持单个 `url` 查询与 `url.$in` 批量查询。
3. 已支持基于 `X-LC-Id` / `X-LC-Key` 的写接口鉴权，对应服务端环境变量 `APP_ID` / `APP_KEY`；未配置凭证时写请求默认拒绝，阅读接口保持公开。
4. 已提供 `GET /healthz` 健康检查接口与 `GET /runtime` 运行时信息接口。
5. 已提供基础版写接口限流与短时去重能力，限流身份只使用可信客户端 IP，并使用有界 LRU + TTL 存储。
6. 已支持 `X-LC-Sign` 与时间戳窗口校验，可作为 `X-LC-Key` 之外的兼容鉴权方式。
7. 已支持基于来源白名单的 CORS 配置；默认行为是放开跨域，只有显式配置 `CORS_ALLOW_ORIGINS` 后才会按白名单限制来源。CORS 不是鉴权，不能替代 `APP_ID` / `APP_KEY`。
8. 默认最大请求体大小已收紧为 16 KiB，并且仍可通过 `MAX_BODY_SIZE` 配置覆盖。
9. Node.js / Docker / Bun / 当前 Vercel 路线使用 SQLite 存储。
10. Cloudflare Workers 路线使用 D1 存储。
11. `objectId` 已切换为接近 MongoDB / LeanCloud 风格的 24 位十六进制字符串，而不是 UUID。
12. 服务端通用装配、中间件与核心业务已经拆分到 workspace 结构中的 `apps/server` 与 `packages/core`。
13. 当前已有类型检查、lint、构建、基础接口测试，以及 LeanCloud Counter JSONL -> SQLite / D1 迁移测试。

## 平台入口与最终运行文件

当前各平台入口关系如下：

| 平台 | 开发入口 | 构建产物入口 | 最终运行链路 |
| --- | --- | --- | --- |
| Node.js 自托管 | `apps/server/src/index.ts` | `dist/index.mjs` | `index.ts` -> `node-app.ts` -> `app.ts` -> `packages/core/src/routes/index.ts` |
| Docker | 构建时同 Node | `dist/index.mjs` | Docker `CMD ["node", "dist/index.mjs"]`，实际仍走 Node 入口链路 |
| Bun | `apps/server/src/bun.ts` | `dist/bun.mjs` | `bun.ts` -> `node-app.ts` -> `app.ts` |
| Cloudflare Workers | `apps/server/src/cloudflare-workers.ts` | `dist/cloudflare-workers.mjs` | `cloudflare-workers.ts` -> `cloudflare-app.ts` -> `app.ts` |
| Vercel | `apps/server/src/vercel.ts` | `dist/vercel.mjs`，经 `api/index.js` 转发 | `api/index.js` -> `dist/vercel.mjs` -> `vercel.ts` -> `node-app.ts` -> `app.ts` |

补充说明：

1. 真正承载通用 Hono 应用装配的是 `apps/server/src/app.ts`。
2. 真正承载兼容 API 业务逻辑的是 `packages/core/src/routes/index.ts`。
3. Node.js、Docker、Bun、Vercel 当前都复用 `apps/server/src/node-app.ts`，也就是 SQLite 路线。
4. Workers 单独走 `apps/server/src/cloudflare-app.ts`，也就是 D1 路线。
5. Vercel 目前保留了入口适配代码，但仍不作为当前阶段推荐的生产部署目标。

## 依赖要求

1. Node.js >= 22.13

## 兼容接入说明

这个项目本质上是一个**兼容旧 LeanCloud Counter 接口的后端服务**，不是要求你重写 Hexo 前端模板的全新协议。

对已经在使用 `hexo-leancloud-counter`、 `leancloud_visitors` 或其他兼容 LeanCloud Counter 调用方式的站点来说，当前迁移的核心点是：

1. 先部署本项目后端服务。
2. 把 Hexo 或主题配置中的 `server_url` 改成你部署出来的服务地址。
3. `app_id` 和 `app_key` 保持与后端配置的 `APP_ID`、`APP_KEY` 一致。

也就是说，**当前阶段最重要的接入变化就是 `server_url` 必填**。因为请求不再发往 LeanCloud 官方服务，而是发往你部署的这个兼容后端。

补充说明：

1. 当前代码已经兼容常见的 `leancloud_visitors` 查询、新建和自增调用。
2. 当前已经支持 `X-LC-Sign: md5(timestamp + App Key),timestamp` 这一兼容签名格式，并支持通过 `SIGN_MAX_AGE_MS` 控制允许的时间偏移窗口。
3. 阅读接口默认保持公开；写接口默认要求配置 `APP_ID` / `APP_KEY`。两者都配置后，请求头中的 `X-LC-Id` 必须匹配，并且客户端需要提供 `X-LC-Key` 或 `X-LC-Sign` 二选一。只配置其中一项会被视为配置错误，写请求会被拒绝。
4. 如果确实需要兼容旧的匿名写入行为，必须显式设置 `ALLOW_ANONYMOUS_WRITES=true`。默认值为 `false`。
5. 单次阅读量自增默认最多 1，可通过 `MAX_INCREMENT_AMOUNT` 调整；新建 Counter 的初始阅读量默认最多 1，可通过 `MAX_INITIAL_TIME` 调整。
6. 当前默认 CORS 是放开的，保持“只改后端 API 地址即可接入”的直觉路径；如果你需要收紧浏览器跨域来源，再显式配置 `CORS_ALLOW_ORIGINS`。CORS 不是鉴权。
7. `hexo-leancloud-counter-security` 的完整部署期初始化工作流仍未实现，所以现阶段对现有 NexT / Hexo 用户，默认接入路径仍建议先保持 `security: false`；同时请确保服务端配置了写接口凭证，或明确开启匿名写入。

### Hexo 配置示例

下面给出一个现有 Hexo / NexT 项目可直接参考的 `_config.yml` 配置片段：

```yaml
leancloud_visitors:
  enable: true
  app_id: xxxxxxxxxxxxx # <your app id>
  app_key: xxxxxxxxxxxxx # <your app key>
  server_url: https://counter.example.com # 必填，改成你部署的本项目后端地址
  # Dependencies: https://github.com/theme-next/hexo-leancloud-counter-security
  # If you don't care about security in leancloud counter and just want to use it directly
  # (without hexo-leancloud-counter-security plugin), set `security` to `false`.
  security: false
```

如果你之前已经在主题里启用了 `leancloud_visitors`，通常不需要改模板逻辑，优先只改这里的 `server_url` 即可。

## 安装

```sh
pnpm install
```

## 本地开发

```sh
pnpm run dev
```

## 构建

```sh
pnpm run build
```

## 测试

```sh
pnpm run test
```

## 代码检查

```sh
pnpm run typecheck
pnpm run lint
```

## 部署说明

1. Node.js 自托管：构建后执行 `node dist/index.mjs`。
2. Docker：镜像最终执行的也是 `node dist/index.mjs`。
3. Cloudflare Workers：`wrangler.toml` 开发环境入口是 `apps/server/src/cloudflare-workers.ts`，生产入口是 `dist/cloudflare-workers.mjs`。
4. Vercel：当前通过 `api/index.js` 转发到 `dist/vercel.mjs`，但由于当前阶段没有外部数据库方案，不推荐作为生产落地路径。

## 部署后如何接到现有 Hexo 站点

1. 在服务端设置好 `APP_ID`、`APP_KEY`，并部署服务。
2. 在 Hexo 或主题配置中，把 `leancloud_visitors.server_url` 改成部署后的服务地址。
3. 保持 `leancloud_visitors.app_id`、`leancloud_visitors.app_key` 与服务端一致。
4. 如果你需要启用更严格的浏览器来源限制，再在服务端配置 `CORS_ALLOW_ORIGINS`。
5. 当前若仍沿用现有 NexT / Hexo 默认接法，建议先保持 `leancloud_visitors.security: false`；若你有自定义客户端，也可以改为发送 `X-LC-Sign`。

这样前端请求仍然走原有 LeanCloud Counter 风格接口，但实际命中的已经是本项目提供的兼容后端。

补充说明：当前限流与短时去重是服务端内存级的基础防护，目标是降低恶意高频提交的影响，而不是提供绝对防刷保证；在多实例部署下，它也不是全局一致的强约束。限流默认只使用可信客户端 IP，不再把 `User-Agent` 作为身份；如果服务部署在反向代理之后，需要显式设置 `TRUST_PROXY=true`，并确保代理会覆盖/追加 `X-Real-IP` 或 `X-Forwarded-For`。`TRUST_PROXY` 按单层可信代理设计；多层代理请在边缘统一写入真实客户端 IP，或直接使用 Cloudflare/Vercel 的平台头。当前默认 CORS 为放开状态，只有在你显式配置 `CORS_ALLOW_ORIGINS` 后才会切换到来源白名单模式。

### 安全默认值与相关环境变量

- `APP_ID` / `APP_KEY`：写接口凭证。默认未配置时写请求返回 401，阅读请求仍公开。只配置一项会被视为配置错误。
- `ALLOW_ANONYMOUS_WRITES`：默认 `false`；仅在你明确接受匿名写入时设为 `true`。
- `MAX_INCREMENT_AMOUNT`：单次 `Increment` 允许的最大增长量，默认 `1`。
- `MAX_INITIAL_TIME`：新建 Counter 时允许的初始阅读量上限，默认 `1`。
- `TRUST_PROXY`：默认 `false`；仅在可信反向代理之后设为 `true`。
- `MAX_BODY_SIZE`：默认 `16384`（16 KiB）。
- `DEBUG_ERRORS` / `DEBUG_RUNTIME`：默认 `false`；仅本地调试时开启，生产环境不要返回堆栈或运行时细节。

`APP_KEY` 在 NexT / `leancloud_visitors` 的浏览器直连模式下会随前端 JS 下发，因此它只能用于兼容性校验，不能当作防止刷量的强密钥；真正的防刷应依赖边缘限流、WAF 或服务端签发的短期凭证。

## 迁移脚本

当前已经提供 LeanCloud Counter JSONL 到 SQLite 和 Cloudflare D1 的迁移脚本。

其中 `Counter.jsonl` 这类迁移源文件，需要你自行从 LeanCloud 后台导出获得。这个项目只负责消费已经导出的数据文件，不负责替你从 LeanCloud 在线拉取历史数据。

执行前请注意：

1. 当前脚本是破坏性导入，执行时会清空目标数据库中的 `counters` 表。
2. 需要同时显式传入 `--reset` 和 `--force` 才会真正执行。
3. D1 路线不直接调用 Cloudflare REST API，而是通过项目内安装的 Wrangler CLI 执行 `wrangler d1 execute --file`。这样认证、账号上下文和 `--local` / `--remote` 切换都复用官方工具链。
4. 如果 LeanCloud 后台后续停运，你将无法再从后台导出这些历史 Counter 数据；因此如果你还在使用 LeanCloud Counter，建议尽快把相关数据导出并妥善备份。

### 迁移到 SQLite

示例：

```sh
pnpm run migrate:leancloud -- --source ./exports/Counter.jsonl --target sqlite --sqlite-path ./data/counters.sqlite --reset --force
```

也可以通过环境变量执行：

```sh
MIGRATION_SOURCE=./exports/Counter.jsonl \
SQLITE_PATH=./data/counters.sqlite \
MIGRATION_RESET=true \
MIGRATION_FORCE=true \
pnpm run migrate:leancloud
```

### 迁移到 D1

本地 D1：

```sh
pnpm run migrate:leancloud -- --source ./exports/Counter.jsonl --target d1 --d1-database hexo-cloudflare-counter --local --reset --force
```

远程 D1：

```sh
pnpm run migrate:leancloud -- --source ./exports/Counter.jsonl --target d1 --d1-database hexo-cloudflare-counter --remote --reset --force
```

也可以通过环境变量执行远程导入：

```sh
MIGRATION_SOURCE=./exports/Counter.jsonl \
MIGRATION_TARGET=d1 \
MIGRATION_D1_DATABASE=hexo-cloudflare-counter \
MIGRATION_D1_REMOTE=true \
MIGRATION_RESET=true \
MIGRATION_FORCE=true \
pnpm run migrate:leancloud
```

补充说明：

1. 如果未传 `--d1-database`，脚本会尝试从 `wrangler.toml` 的 `database_name` 自动解析。
2. 可以通过 `--wrangler-config <path>` 指定自定义 Wrangler 配置文件。
3. 可以通过 `--wrangler-env <name>` 指定 Wrangler 环境，例如 `dev`。
4. 远程 D1 导入前需要先完成 `wrangler login` 或配置好 `CLOUDFLARE_API_TOKEN` 等认证信息。

## 部署环境变量示例

### Node.js 自托管

```bash
export NODE_ENV=production
export PORT=3000
export SQLITE_PATH=./data/counters.sqlite
export APP_ID=your-app-id
export APP_KEY=your-app-key
export RATE_LIMIT_MAX_WRITES=60
export RATE_LIMIT_WINDOW_MS=60000
export DEDUPE_WINDOW_MS=15000
export SIGN_MAX_AGE_MS=300000
export MAX_INCREMENT_AMOUNT=1
export MAX_INITIAL_TIME=1
export TIMEOUT=60000
export MAX_BODY_SIZE=16384
# 仅在可信反向代理之后开启
# export TRUST_PROXY=true
# 仅在你明确接受匿名写入时开启
# export ALLOW_ANONYMOUS_WRITES=true

pnpm run build
pnpm start
```

如果需要限制浏览器来源，再额外配置：

```bash
export CORS_ALLOW_ORIGINS=https://blog.example.com
```

### Docker

```bash
docker run --rm \
  -p 3000:3000 \
  -e NODE_ENV=production \
  -e SQLITE_PATH=/app/data/counters.sqlite \
  -e APP_ID=your-app-id \
  -e APP_KEY=your-app-key \
  -e RATE_LIMIT_MAX_WRITES=60 \
  -e RATE_LIMIT_WINDOW_MS=60000 \
  -e DEDUPE_WINDOW_MS=15000 \
  -e SIGN_MAX_AGE_MS=300000 \
  -e MAX_INCREMENT_AMOUNT=1 \
  -e MAX_INITIAL_TIME=1 \
  -e TIMEOUT=60000 \
  -e MAX_BODY_SIZE=16384 \
  -v hexo-counter-data:/app/data \
  -v hexo-counter-logs:/app/logs \
  caomeiyouren/hexo-cloudflare-counter:latest
```

镜像以非 root 用户运行；如果使用宿主目录挂载 `/app/data` 或 `/app/logs`，请先确保目录对容器内 `app` 用户可写。仓库内的 `docker-compose.yml` 已改用命名卷，避免该权限问题。

如果需要限制浏览器来源，再额外追加：

```bash
-e CORS_ALLOW_ORIGINS=https://blog.example.com
```

### Cloudflare Workers

`wrangler.toml` 示例：

```toml
name = "hexo-cloudflare-counter"
main = "dist/cloudflare-workers.mjs"
compatibility_date = "2026-02-24"
compatibility_flags = ["nodejs_compat"]
assets = { directory = "public" }

[vars]
RATE_LIMIT_MAX_WRITES = "60"
RATE_LIMIT_WINDOW_MS = "60000"
DEDUPE_WINDOW_MS = "15000"
SIGN_MAX_AGE_MS = "300000"
MAX_INCREMENT_AMOUNT = "1"
MAX_INITIAL_TIME = "1"
TIMEOUT = 60000
MAX_BODY_SIZE = 16384

[[d1_databases]]
binding = "COUNTER_DB"
database_name = "hexo-cloudflare-counter"
database_id = "your-d1-database-id"
```

写接口凭证请通过 secrets 设置，不要写进 `wrangler.toml`：

```bash
npx wrangler secret put APP_ID
npx wrangler secret put APP_KEY
```

如果需要限制浏览器来源，再在 `[vars]` 中额外添加：

```toml
CORS_ALLOW_ORIGINS = "https://blog.example.com"
```

本地开发时可以继续使用 `wrangler.toml` 中的 `env.dev` 配置，并通过 `pnpm run dev:wrangler` 启动。

Cloudflare Workers Builds 默认使用 pnpm 9.10.0，而本项目的 `overrides`、`minimumReleaseAge` 等配置写在 `pnpm-workspace.yaml` 中（需要 pnpm 10+）。`package.json` 的 `packageManager` 字段把构建固定到 pnpm 11，请勿删除，否则会因 `ERR_PNPM_LOCKFILE_CONFIG_MISMATCH` 导致构建失败。

当前设计和阶段状态见 `docs/plan.md` 与 `docs/todo.md`。

## 提交

```sh
pnpm run commit
```


## 👤 作者


**CaoMeiYouRen**

* Website: [https://blog.cmyr.ltd/](https://blog.cmyr.ltd/)

* GitHub: [@CaoMeiYouRen](https://github.com/CaoMeiYouRen)


## 🤝 贡献

欢迎 贡献、提问或提出新功能！<br />如有问题请查看 [issues page](https://github.com/CaoMeiYouRen/hexo-cloudflare-counter/issues). <br/>贡献或提出新功能可以查看[contributing guide](https://github.com/CaoMeiYouRen/hexo-cloudflare-counter/blob/master/CONTRIBUTING.md).

## 💰 支持

如果觉得这个项目有用的话请给一颗⭐️，非常感谢

<a href="https://afdian.com/@CaoMeiYouRen">
  <img src="https://oss.cmyr.dev/images/202306192324870.png" width="312px" height="78px" alt="在爱发电支持我">
</a>


## 🌟 Star History

[![Star History Chart](https://api.star-history.com/svg?repos=CaoMeiYouRen/hexo-cloudflare-counter&type=Date)](https://star-history.com/#CaoMeiYouRen/hexo-cloudflare-counter&Date)

## 📝 License

Copyright © 2026 [CaoMeiYouRen](https://github.com/CaoMeiYouRen).<br />
This project is [MIT](https://github.com/CaoMeiYouRen/hexo-cloudflare-counter/blob/master/LICENSE) licensed.

***
_This README was generated with ❤️ by [cmyr-template-cli](https://github.com/CaoMeiYouRen/cmyr-template-cli)_
