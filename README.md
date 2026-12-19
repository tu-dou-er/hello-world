# Youku StartPage

基于 [Sip-StartPage](https://github.com/bgibson72/Sip-StartPage) 的视觉与功能方向制作的 Cloudflare Workers 起始页改造版。首页与管理后台由同一个 Worker 提供，配置保存在 Cloudflare D1；无需常驻服务器。

> 上游参考项目 README 声明 MIT License。本项目保留其简洁起始页、玻璃质感卡片、分类快捷链接和多主题的设计方向；当前版本的前后端代码为本项目实现。若继续合并上游源文件，请同时保留上游版权和许可证声明。

## 部署到 Cloudflare Workers

本项目使用 Cloudflare Workers + D1。需要先在 Cloudflare 创建 D1 数据库，然后将数据库 ID 配置为构建环境变量；部署脚本会自动生成临时 Wrangler 配置、执行迁移并部署 Worker。无需手动编辑 `wrangler.toml`，也无需在 Worker 设置中重复添加 D1 绑定。

### 1. 创建 D1 数据库

在 Cloudflare Dashboard → **Storage & Databases → D1 SQL Database** 中创建数据库，数据库名称必须为：

```text
startpage
```

创建后复制数据库详情页中的完整 **Database ID**。

### 2. 配置 Workers Builds 环境变量

在 Cloudflare Worker 的 **Settings → Builds → Environment variables**（或构建配置中的环境变量区域）添加：

| 名称 | 值 |
|---|---|
| `D1_DATABASE_ID` | 上一步复制的完整 Database ID |

请完整复制，不要自行删字符、加连字符或添加引号。该值只用于部署脚本生成临时配置，不会写回仓库。

### 3. 设置构建和部署命令

- Worker 名称：`hello-world`
- Install command：`bun install` 或 `npm install`
- Deploy command：`npm run deploy`

构建使用的 Cloudflare API Token 需要具备 Workers Scripts Edit 和 D1 Edit 权限。

### 4. 后台密码

首次部署后，在 Worker 的 **Settings → Variables and Secrets** 中添加 `ADMIN_PASSWORD` Secret，再重新部署。不要把管理密码写入 GitHub 仓库。

### 部署脚本的工作方式

`npm run deploy` 会读取 `D1_DATABASE_ID`，将其写入临时 `.wrangler.deploy.toml`，先对远程 `startpage` 数据库执行 `migrations/`，再部署 `hello-world`。迁移和部署使用同一份临时配置。无论成功或失败，临时配置都会清理；仓库中的 `wrangler.toml` 不会被修改。

## 功能

- Sip 风格首页：问候语、时钟、搜索、分类快捷链接、天气、每日短句。
- `/youku` 管理入口：密码登录、编辑分类/网站名称/网址/图标、天气城市、温度单位、搜索引擎、主题和明暗模式。
- 配置保存在 D1，多个设备访问同一域名时共享配置。
- JSON 配置导入/导出。
- Workers Static Assets 提供静态文件，Worker 处理 API。
- 天气使用 Open-Meteo 免费接口（不需要 API Key）。

## 本地手动部署

需要 Node.js 20+、npm 和已登录 Cloudflare 的 Wrangler。先按上文创建 `startpage` 数据库，并在当前 shell 中设置环境变量 `D1_DATABASE_ID`，再运行：

```bash
npm install
npx wrangler login
npm run deploy
```

部署脚本会自动处理临时配置、远程迁移和 Worker 部署。

## 更新项目

使用 GitHub Workers Builds 自动部署时，推送到已连接的生产分支即可触发重新部署；请确保构建环境变量 `D1_DATABASE_ID` 持续存在，部署命令为 `npm run deploy`。本地手动更新时：

```bash
git pull
npm install
npm run deploy
```

D1 数据不会因 Worker 重新部署而清空。更新数据库结构时，新增迁移文件即可；部署命令会应用尚未执行的迁移。

## 其他平台

本项目使用 Cloudflare Workers API 和 D1 绑定，不能直接上传到普通静态托管服务就获得完整管理后台。迁移到 Node.js/VPS/其他平台，需要替换 `src/index.js` 中的 Worker 路由与 D1 数据访问层（例如改用 SQLite/PostgreSQL）；`public/` 前端文件可以复用。Cloudflare 是本项目的正式目标平台。

## 安全说明

- 管理密码通过 Cloudflare Worker Secret 注入，不写入仓库。
- 登录成功后使用 HttpOnly、Secure、SameSite=Lax 会话 Cookie；会话 token 只以 SHA-256 摘要形式写入 D1，默认 14 天过期。
- 修改配置接口要求有效会话并校验同源 Origin。
- 建议在 Cloudflare Dashboard 为 `/api/admin/login` 配置 Rate Limiting，降低密码猜测风险。
- 不要将 D1 数据库绑定或管理密码公开给前端。

## 目录结构

```text
.
├── migrations/0001_init.sql
├── public/
│   ├── index.html
│   ├── app.css
│   ├── app.js
│   ├── admin.html
│   ├── admin.css
│   └── admin.js
├── src/index.js
├── scripts/deploy.mjs
├── wrangler.toml
└── package.json
```
