# Youku StartPage

基于 [Sip-StartPage](https://github.com/bgibson72/Sip-StartPage) 的视觉与功能方向制作的 Cloudflare Workers 起始页改造版。首页与管理后台由同一个 Worker 提供，配置保存在 Cloudflare D1；无需常驻服务器。

> 上游参考项目 README 声明 MIT License。本项目保留其简洁起始页、玻璃质感卡片、分类快捷链接和多主题的设计方向；当前版本的前后端代码为本项目实现。若继续合并上游源文件，请同时保留上游版权和许可证声明。

## 部署到 Cloudflare Workers

先将本项目 Fork 到自己的 GitHub 账户，再在 Cloudflare Dashboard 中选择 **Workers & Pages → Create application → Import a repository**，连接你自己的 Fork。部署时使用以下设置：

- **Build command**：`npm install`（或保留 Cloudflare 自动检测的安装命令）
- **Deploy command**：`npm run deploy`
- **Worker name**：`youku-startpage`（建议与项目配置保持一致）

### 首次部署前：创建 D1 数据库

这一步只需做一次：

1. 打开 Cloudflare Dashboard → **Storage & databases → D1 SQL Database**。
2. 创建数据库，名称填写 `youku-startpage`。
3. 打开刚创建的数据库详情页，复制 **Database ID**。

### 设置环境变量

在 Cloudflare Workers Builds 的项目设置中，找到 **Environment variables**，添加：

| 变量名 | 值 |
|---|---|
| `D1_DATABASE_ID` | 上一步复制的 D1 Database ID |

同时确认 Cloudflare 构建使用的 API Token 有 **Workers Scripts: Edit** 和 **D1: Edit** 权限。`D1_DATABASE_ID` 不是密码，可以作为构建环境变量填写；后台密码请继续使用 Worker Secret。

部署脚本会自动把 `D1_DATABASE_ID` 临时注入 Wrangler 配置，先执行远程 D1 migrations，再部署 Worker。生成的临时配置不会提交到 Git，也不需要手动编辑 `wrangler.toml`。以后更新代码时，正常推送即可自动部署，不需要重新创建数据库或修改 ID。

首次部署后，在 Worker 的 **Settings → Variables and Secrets** 中添加 `ADMIN_PASSWORD` Secret，再重新部署。不要把后台密码写入 GitHub 仓库或普通环境变量。

### 手动部署（备用方式）

需要：Cloudflare 账户、Node.js 20+、npm，以及已创建的 `youku-startpage` D1 数据库。

```bash
git clone https://github.com/你的用户名/你的仓库名.git
cd 你的仓库目录
npm install
npx wrangler login
```

在当前终端设置数据库 ID，然后部署：

```bash
# Linux / macOS
export D1_DATABASE_ID="你的 D1 Database ID"
npm run deploy
```

Windows PowerShell：

```powershell
$env:D1_DATABASE_ID="你的 D1 Database ID"
npm run deploy
```

部署脚本会自动执行数据库迁移和 Worker 部署。后台密码可通过以下命令设置：

```bash
npx wrangler secret put ADMIN_PASSWORD
```

部署完成后：

- 首页：`https://你的-worker.你的子域名.workers.dev/`
- 管理后台：`https://你的-worker.你的子域名.workers.dev/youku`

## 功能

- Sip 风格首页：问候语、时钟、搜索、分类快捷链接、天气、每日短句。
- `/youku` 管理入口：密码登录、编辑分类/网站名称/网址/图标、天气城市、温度单位、搜索引擎、主题和明暗模式。
- 配置保存在 D1，多个设备访问同一域名时共享配置。
- JSON 配置导入/导出。
- Workers Static Assets 提供静态文件，Worker 处理 API。
- 天气使用 Open-Meteo 免费接口（不需要 API Key）。

## 手动部署（备用方式）

需要：Cloudflare 账户、Node.js 20+、npm。

### 1. 下载项目并安装依赖

```bash
git clone https://github.com/你的用户名/你的仓库名.git
cd 你的仓库目录
npm install
npx wrangler login
```

也可以在 GitHub 页面下载 ZIP 后解压，再进入项目目录。

### 2. 创建 D1 数据库

```bash
npx wrangler d1 create youku-startpage
```

命令会返回 `database_id`。打开 `wrangler.toml`，将：

```toml
database_id = "REPLACE_WITH_D1_DATABASE_ID"
```

替换成实际 ID。数据库名称保持 `youku-startpage`。

### 3. 设置后台密码

```bash
npx wrangler secret put ADMIN_PASSWORD
```

按提示输入一个足够长且独立的管理密码。不要把密码写入 `wrangler.toml`、GitHub 或代码文件。

### 4. 部署

```bash
npm run deploy
```

该命令会先把 `migrations/` 中尚未执行的迁移应用到远程 D1，再部署 Worker。无需手动重复初始化数据库。

部署完成后：

- 首页：`https://你的-worker.你的子域名.workers.dev/`
- 管理后台：`https://你的-worker.你的子域名.workers.dev/youku`

### 5. 绑定自己的域名

Cloudflare Dashboard → Workers & Pages → 选择 Worker → Settings → Domains & Routes → Add → Custom Domain，绑定你的域名或子域名。域名需位于可用的 Cloudflare DNS 区域中。后台路径固定为 `/youku`，无需额外配置路由。

## 更新项目

使用 Cloudflare Workers Builds 自动部署时，推送到已连接的生产分支即可触发重新部署；确保构建环境中的 `D1_DATABASE_ID` 变量保持设置。手动部署时：

```bash
git pull
npm install
# 确保当前终端已设置 D1_DATABASE_ID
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
├── wrangler.toml
└── package.json
```
