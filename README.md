# Youku StartPage

基于 Sip-StartPage 的视觉与功能方向制作的 Cloudflare Workers 起始页改造版。首页与管理后台由同一个 Worker 提供，配置保存在 Cloudflare D1；无需常驻服务器。

> 上游参考： [bgibson72/Sip-StartPage](https://github.com/bgibson72/Sip-StartPage)（README 声明 MIT License）。本项目保留其“简洁起始页、玻璃质感卡片、分类快捷链接、多主题”的设计方向，前后端代码为本项目实现。若继续合并上游源文件，请同时保留上游版权和许可证声明。

## 功能

- Sip 风格首页：问候语、时钟、搜索、分类快捷链接、天气、每日短句。
- `/youku` 管理入口：密码登录、编辑分类/网站名称/网址/图标、天气城市、温度单位、搜索引擎、主题和明暗模式。
- 配置保存在 D1，多个设备访问同一域名时共享配置。
- JSON 配置导入/导出。
- Workers Static Assets 提供静态文件，Worker 处理 API。
- 天气使用 Open-Meteo 免费接口（不需要 API Key）。

## Cloudflare 部署（推荐）

需要：Cloudflare 账户、已安装 Node.js 20+、npm。

### 1. 下载项目并安装依赖

```bash
git clone https://github.com/你的用户名/youku-startpage.git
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

### 3. 初始化数据库表

```bash
npx wrangler d1 migrations apply youku-startpage --remote
```

### 4. 设置后台密码

```bash
npx wrangler secret put ADMIN_PASSWORD
```

按提示输入一个足够长且独立的管理密码。不要把密码写入 `wrangler.toml`、GitHub 或代码文件。

### 5. 本地预览

```bash
npm run dev
```

打开终端输出的本地地址：

- 首页：`http://localhost:8787/`
- 管理后台：`http://localhost:8787/youku`

本地预览时可使用 `.dev.vars` 设置 `ADMIN_PASSWORD=你的测试密码`（该文件已加入 `.gitignore`）。

### 6. 部署

```bash
npm run deploy
```

部署完成后：

- 首页：`https://你的-worker.你的子域名.workers.dev/`
- 后台：`https://你的-worker.你的子域名.workers.dev/youku`

### 7. 绑定自己的域名

Cloudflare Dashboard → Workers & Pages → 选择 `youku-startpage` → Settings → Domains & Routes → Add → Custom Domain，绑定你的域名或子域名。DNS 由 Cloudflare 自动配置（域名需在可用的 Cloudflare DNS 区域中）。

如果希望后台地址是 `https://你的域名/youku`，无需额外配置路由；本项目已内置该路径。

## 更新项目

```bash
git pull
npm install
npm run deploy
```

D1 数据不会因 Worker 重新部署而清空。更新数据库结构时再执行迁移命令。

## 其他平台

本项目使用 Cloudflare Workers API 和 D1 绑定，不能直接把整个项目上传到普通静态托管服务就获得完整管理后台。若要迁移到 Node.js/VPS/其他平台，需要替换 `src/index.js` 中的 Worker 路由与 D1 数据访问层（例如改用 SQLite/PostgreSQL），`public/` 前端文件可以复用。Cloudflare 是本项目的正式目标平台。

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
