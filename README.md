# Youku StartPage

基于 [Sip-StartPage](https://github.com/bgibson72/Sip-StartPage) 的视觉与功能方向制作的 Cloudflare Workers 起始页改造版。首页与管理后台由同一个 Worker 提供，配置保存在 Cloudflare D1；无需常驻服务器。

> 上游参考项目 README 声明 MIT License。本项目保留其简洁起始页、玻璃质感卡片、分类快捷链接和多主题的设计方向；当前版本的前后端代码为本项目实现。若继续合并上游源文件，请同时保留上游版权和许可证声明。

## 一键部署到 Cloudflare

**推荐方式：点击下面的按钮。** Cloudflare 会引导你授权 GitHub、复制项目到自己的 GitHub 账户，并自动创建 Worker 所需的 D1 数据库、配置数据库绑定以及设置持续部署。

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/AadamTaylor/youku-startpage)

> **注意：** 上面的按钮使用预设仓库地址 `AadamTaylor/youku-startpage`。要让按钮真正可用，必须先将本项目上传到该 GitHub 仓库并设为 Public；如果你使用了其他仓库名称，请把按钮链接中的仓库 URL 换成实际的公开仓库地址。当前 ZIP 尚未自动发布到 GitHub。

### 一键部署会做什么？

1. 打开 Cloudflare 的 Deploy to Cloudflare 页面，并授权访问 GitHub。
2. Cloudflare 将项目复制到你的 GitHub 账户，创建自己的项目仓库。
3. Cloudflare 根据 `wrangler.toml` 自动创建并绑定 D1 数据库。
4. 项目的部署命令会先执行 D1 migrations，再部署 Worker。
5. 部署成功后，Cloudflare 会给出 `workers.dev` 访问地址，并配置 GitHub 后续推送自动部署。

第一次部署仍需要你在 Cloudflare 页面确认账户、Worker 名称及 GitHub 授权。**后台密码不会预设为公开密码**：首次部署后，请在 Worker 的 Settings → Variables and Secrets 中添加 `ADMIN_PASSWORD` Secret，再重新部署。不要把密码写入 GitHub 仓库。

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
git clone https://github.com/AadamTaylor/youku-startpage.git
cd youku-startpage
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

使用 GitHub 自动部署时，推送到生产分支即可触发重新部署。手动部署时：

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
├── wrangler.toml
└── package.json
```
