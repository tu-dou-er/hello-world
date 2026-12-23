# Youku · Sip StartPage（Cloudflare Workers 版）

本项目以你提供的 `bgibson72/Sip-StartPage` 原版源码为前台基础。原版 `style.css`、字体、图标和主题资源保持原样；`index.html` 仅调整资源绝对路径并将入口脚本替换为 Worker 启动器；`script.js` 只调整启动时机，以便 Worker 先装载 D1 配置。

## 页面

- `/`：访客首页，只读取 D1 中已发布的数据，不显示 Youku 管理工具。
- `/youku`：管理入口（支持 `/youku`、`/youku/` 及其子路径）。未登录显示管理员密码页；登录后加载同一套 Sip 首页与 Youku 可视化编辑工具。

## 编辑器能力

- 原版分类卡片：独立设置窗口（名称、图标、背景/文字颜色、圆角、内边距、每行链接数）、网格拖放、宽度/高度调整、隐藏/显示、锁定/解锁和复制。
- 自定义模块库：文本、图片、HTML、分隔线、空白容器；支持内容编辑、复制、隐藏/显示、锁定/解锁和删除。
- 自定义模块外观：背景色、文字色、圆角、内边距、透明度、字号、文字对齐。
- 桌面、平板、手机分别保存 X/Y 网格坐标、宽度列数和高度行数。拖动时按网格吸附；发生占位冲突时，将其他模块向下顺延，避免模块相互覆盖。
- 自定义模块设置窗口也可直接编辑网格横纵坐标、宽度和高度。
- 自动保存到 D1 草稿；手动发布后访客首页才更新。
- 撤销/重做、JSON 备份导入/导出。
- 原版 Sip 的主题、深浅模式、搜索、天气、名言、分类/链接设置等功能继续由原版代码处理。

当前网格定位已支持 X/Y、横向宽度、纵向高度、网格吸附和基础碰撞避让；拖动参考线、多选对齐、模块库可视化面板，以及页头/搜索/页脚的完整独立布局编辑仍在后续完善中。
## Cloudflare 部署

继续使用已经创建的资源，不要重新创建：

- Worker：`hello-world`
- D1：`startpage`
- D1 binding：`DB`
- Static Assets binding：`ASSETS`

Workers Builds 中继续使用已有 `D1_DATABASE_ID` 环境变量。部署命令：

```bash
npm run deploy
```

部署脚本先应用尚未执行的 D1 迁移，再部署 Worker。`0002_draft_published.sql` 只增加草稿/发布状态表，不删除旧表。

在 Worker 的 Settings → Variables and Secrets 中设置 `ADMIN_PASSWORD` Secret。已经设置过的密码可以继续使用；忘记时只需更新 Secret，不需要重建 D1。

## 上游源码完整性

项目不额外打包整份上游仓库归档。首页运行所需的原版 HTML、CSS、JavaScript、字体、图标与图片资源直接保留在 `public/`，只对入口加载和管理功能做必要适配。

## 安全与数据说明

- 管理 API 全部要求有效的 HttpOnly 会话 Cookie；会话令牌只以 SHA-256 摘要形式写入 D1。
- 管理登录按客户端 IP 摘要限制 15 分钟内最多 8 次失败尝试（迁移 `0003_admin_login_rate_limit.sql`）。
- 写请求校验同源 Origin；HTML 自定义模块放入无同源权限的 sandbox iframe。
- D1 草稿与正式发布数据分离；访客只读取已发布数据。
- 大型背景图不建议以 Data URL 存入 D1；推荐使用 HTTPS 图片地址。

## 目录

- `public/index.html`、`public/style.css`、`public/script.js`：Sip 原版前台（入口/启动时机有必要的适配）
- `public/bootstrap.js`：加载 D1 发布数据或管理草稿，并启动原版前台
- `public/editor.js`、`public/editor.css`：管理模式可视化编辑器
- `public/modules.js`、`public/modules.css`：访客端自定义模块和响应式布局渲染
- `src/index.js`：Worker API、登录会话、D1 草稿/发布接口
- `migrations/`：D1 迁移
- `scripts/deploy.mjs`：使用已有 `D1_DATABASE_ID` 应用迁移并部署

上游项目：<https://github.com/bgibson72/Sip-StartPage>。项目保留其前台运行所需资源；许可信息见项目根目录 `LICENSE`。

## 第五轮编辑器增强

- 管理模式拖动模块时显示实时对齐参考线；参考线只在拖动预览期间出现，不会进入访客首页。
- 参考线按当前设备网格与相邻模块边界计算，辅助判断模块左/右边界及上/下边界是否对齐。
- 增强编辑器控件键盘焦点可见状态，并在指针取消时清理拖动状态与参考线。
- 原版 Sip 页面资源与主题样式继续保留；该轮未改变 Worker/D1 部署绑定及迁移结构。

### Visual editor keyboard and alignment controls

- In `/youku`, focus a module's **拖动** handle and use the arrow keys to move it one grid cell; hold Shift to move three cells.
- Pointer dragging now snaps to nearby edges of neighboring modules, in addition to the grid.
- Press Escape to close an open editor dialog.
- Ctrl/Cmd+Z and Ctrl/Cmd+Y remain available for undo and redo (when focus is not in a text field).


### 页面区域模块管理（第八轮）

管理模式 `/youku` 将页头、搜索区域和页脚作为独立页面区域模块显示。每个区域都有自己的设置窗口，可单独控制是否在访客首页显示；设置保存在 `youkuPageModules`，通过现有草稿/发布流程写入 D1。原版 Sip 的 General、Search、Widgets 详细设置仍可从各自模块设置窗口打开。访客端由 `modules.js` 应用已发布的区域显示状态，管理端保留隐藏区域的淡化编辑提示。

## 第九轮编辑器更新

- 页头、搜索区域、页脚模块现在可分别设置访客端显示状态及背景色、圆角、内边距、不透明度、宽度和水平对齐方式。
- 这些页面区域样式与显示状态保存在 `youkuPageModules`，编辑端即时预览，发布后由 `modules.js` 应用到访客首页。
- Sip 原版高级设置入口仍然保留；未更改 Worker 路由、D1 binding 或既有迁移。


### 第十轮：页级模块边框与空间控制
- 页头、搜索区、页脚模块增加边框颜色/粗细、最小高度和阴影等级设置。
- 管理端实时应用设置，访客端发布渲染同步应用，仍通过 D1 草稿/发布流程保存。
- 保持 Sip 原版布局结构和核心样式文件不变。


### 第十一轮更新
- 页头、搜索区、页脚模块增加桌面、平板、手机三套独立宽度设置。
- 管理端切换设备预览时同步切换页面区域宽度；访客端根据屏幕断点应用对应设备设置。
- 原有全局宽度配置继续作为桌面和未单独配置设备的兼容回退值。


### 第十二轮：页面区域整体排序

- 管理模式下，页头、搜索区和页脚增加上移/下移控制。
- 分类内容区作为一个整体参与排序，可将搜索区、分类内容和页脚调整到不同顺序。
- 排序写入 `youkuPageModules`，进入 D1 草稿并在发布后由访客端应用。
- 此功能是页面区域级排序，不代表页头内部元素或分类卡片已支持任意跨区域拖拽。


### 第十三轮：页面区域直接拖动排序

- 页头、搜索区、分类内容区和页脚现在除了上移/下移按钮，还可以通过区域工具条中的“拖动排序”手柄直接调整顺序。
- 拖动时根据页面区域的垂直位置即时重排；松开指针后将新顺序写入 `youkuPageModules`，进入 D1 草稿并沿用现有发布流程。
- 鼠标、触控笔和触屏使用 Pointer Events；指针取消或结束时会清理拖动监听与视觉状态。
- 这是页面区域之间的拖放排序，不改变区域内部的 Sip 原版结构，也不代表分类卡片可以拖出分类内容区。

### 第十四轮：分类与自定义模块统一网格设置

- 原版分类模块与自定义模块现在使用同一组网格位置/尺寸编辑字段：横坐标、纵坐标、列宽和行高。
- 两类模块共用同一套当前设备布局数据、网格碰撞避让与位置持久化逻辑；调整某一模块时，冲突模块会向下顺延并一并保存，避免重叠。
- 移除访客端对自定义模块强制单列的响应式覆盖，避免它覆盖已发布的设备专属网格宽度。
- 桌面、平板、手机仍分别保存位置与尺寸；本轮没有更改 Worker、D1 binding 或既有数据库迁移。


### 第十五轮：模块多选与批量布局

- 分类模块和自定义模块均可通过模块工具条的「选择」加入多选集合。
- 顶部工具栏显示当前选择数量，并提供批量左对齐、顶对齐、统一宽度与清空选择。
- 批量操作沿用当前设备网格坐标，结果写入对应设备布局并进入 D1 草稿保存流程。
- 选择状态仅存在于当前管理会话，不会发布到访客页面。

### 第十六轮：多选整体拖动与批量尺寸/间距

- 当拖动手柄所属模块已处于多选状态时，拖动会带动所有已选且未锁定的模块，保持组内相对位置；未选中或锁定模块不会被纳入移动组。
- 多选工具栏新增水平等间距、垂直等间距和统一高度操作；原有左对齐、顶对齐、统一宽度继续保留。
- 批量操作针对当前设备网格布局执行，位置和尺寸继续通过现有布局存储进入 D1 草稿。
- 多选整体拖动沿用网格边界限制、邻近吸附、碰撞避让与对齐参考线；本轮未更改 Worker API、D1 表结构或部署配置。

### 第十七轮：批量模块操作与组合

- 多选工具栏新增批量复制、批量锁定、批量解锁和批量删除；分类模块会连同其链接数据一起复制或删除，自定义模块则同步处理模块定义。
- 新增「组合 / 取消组合」：组合关系分别保存到桌面、平板、手机布局；拖动组合中的模块时，会将同组模块一起纳入移动集合。
- 批量操作写入现有 `youkuLayouts` / `youkuModules` / Sip 分类数据，并沿用撤销快照、自动保存到 D1 草稿和手动发布流程。
- 删除操作会二次确认；锁定状态阻止常规单模块拖动和编辑。组合功能目前作用于分类与自定义模块所在的内容网格，不包括页头、搜索区和页脚页面区域。
- 本轮未修改 Worker API、D1 binding、数据库迁移、Sip 原版 CSS 或原版主脚本。

### 第十八轮：组合布局稳定性与批量编辑历史

- 网格碰撞避让现在以组合为刚性单元处理：组合内部模块保持相对坐标，发生外部碰撞时整体向下避让；不会再逐个推开组合成员。
- 组合拖动、键盘方向键移动、尺寸调整后的碰撞处理共用同一组布局解析逻辑；组合成员通过键盘移动时也会一起移动。拖动到网格边缘时按整个组合的边界限制位移，避免成员相对位置被单独夹紧。
- 含有锁定成员的组合视为整体锁定；锁定模块优先作为碰撞障碍物，不会被其他模块的避让流程擅自推移。
- 批量复制会保留桌面、平板、手机三套来源布局，并为复制出来的组合创建独立组合关系；复制后会对当前设备执行一次碰撞整理。
- 批量复制和批量删除允许只选择一个模块执行；组合仍要求至少两个模块。
- 批量布局、批量操作、拖动结束和键盘移动使用本地存储事务边界，避免一次操作被存成多个中间撤销快照。
- 未修改 Worker API、D1 binding、数据库迁移、Sip 原版 CSS 或原版主脚本。


### 第十九轮：页面区域统一管理与组合移动修正

- 分类内容区现在也作为页面级模块提供独立设置入口，可控制访客端显示、外观、宽度与区域排序；页面区域工具条采用绝对定位，不占用分类/自定义模块网格单元。
- 访客端发布渲染现在同步应用 `page:content` 的隐藏与样式设置，修复此前分类内容区设置只在管理端可见、访客端未完整应用的问题。
- 多选移动会递归展开每个已选模块所属的组合，避免只移动组合中的一个成员；任一组合成员被锁定时，整个移动请求会被拒绝。
- 鼠标拖动与键盘移动统一使用扩展后的移动集合，并按整个移动集合的边界限制位移；碰撞排序会优先处理所有正在移动的组合/模块。
- 取消组合会同时清理桌面、平板、手机三套布局中对应的组合 ID，修复复制组合在不同设备使用独立 ID 时无法全部取消的问题。
- 拖动前先验证目标模块和组合锁定状态，避免无效拖动产生空撤销记录。
- 未更改 Worker API、D1 binding、数据库迁移、Sip 原版 `style.css` 和原版 `script.js`。

### 第二十轮：备份导入安全与恢复保护

- 导入备份前检查文件大小、字段白名单、字段类型和关键 JSON 数据结构；仅接受 Sip / Youku 支持的设置键，未知字段会跳过，不再直接清空整个 localStorage。
- 对分类、自定义模块、模块布局和页面区域布局执行基础结构校验，避免格式错误的备份覆盖当前草稿。
- 导入前显示覆盖范围并要求确认；同名设置会覆盖，未涉及的本地数据保留。
- 导入过程中若浏览器存储写入失败，会尝试回滚到导入前快照，并移除本次导入新增的键。
- 限制备份文件不超过 2 MB、单项不超过 1.5 MB、可导入数据总量不超过 1.8 MB，与 Worker 草稿状态容量保持一致。
- 未更改 Worker API、D1 binding、数据库迁移、部署命令、Sip 原版 CSS 或原版主脚本。

### 第二十一轮：草稿并发保存与备份深层校验

- 草稿保存改为串行执行：同一时间只允许一个 D1 写入请求；保存期间若用户继续修改，会在当前请求完成后重新读取最新本地状态并继续保存，避免旧请求晚返回覆盖较新的草稿。
- 自动保存、手动发布前保存和退出前保存共用同一个保存任务，减少并发写入及状态提示不一致。
- 备份导入增加嵌套结构校验：分类和链接条目、模块数量与字段类型、图片 HTTPS 地址、模块网格坐标及页面区域 ID 均会检查。
- 对导入数据增加合理数量与长度边界，降低异常备份造成页面卡顿、错误布局或异常内容的风险。
- 不修改 Worker API、D1 binding、迁移文件、部署命令及 Sip 原版核心样式/脚本。


### 第二十二轮：备份网址与布局数据校验

- 备份导入现在要求分类 ID 和自定义模块 ID 唯一，并限制名称、图标、网址、标题、内容和替代文本长度。
- 普通网站链接与社交链接仅接受 HTTP/HTTPS 地址；图片模块仍只接受 HTTPS 地址，拒绝 `javascript:`、`data:` 等非网页协议。
- 模块布局校验增加设备数量、模块条目数量、分组 ID、隐藏/锁定布尔值等约束，避免异常数据污染布局状态。
- 导出备份时将下载链接临时加入文档，并延迟释放 Blob URL，降低部分浏览器因立即撤销地址而下载失败的概率。
- 未更改 Sip 原版 CSS/主脚本、Worker API、D1 binding、数据库迁移和 Cloudflare 部署配置。


### 第二十三轮：Sip 原生设置与撤销/重做同步

- 修复撤销/重做只恢复 localStorage、却没有刷新 Sip 内存态的问题。Sip 原生脚本会重新读取设置、问候语、分类和链接，并刷新主题、配色、字体、背景、搜索、天气、页头、页脚和分类网格。
- 备份导入成功后也触发同一套原生运行时刷新，不再只刷新 Youku 编辑器外壳。
- 若导入/撤销时 Sip 设置面板正打开，会同步更新面板控件值，避免界面显示与实际存储不一致。
- 刷新过程不通过 `saveSettings()` 重写原值，避免把恢复动作误识别为新的用户修改或生成额外撤销记录。
- 未更改 Worker API、D1 binding、数据库迁移、Sip 原版核心 CSS 与部署资源命名。


## Round 24 — Youku settings takeover foundation

- Removed the original Sip settings buttons from both visitor and administrator views.
- Visitor mode now hides the settings overlay entirely; `/youku` exposes the settings surface only through the Youku toolbar's **全局设置** entry.
- Rebranded the shared settings surface as **YOUKU 全局设置** and localized its main navigation labels.
- Existing Sip settings controls and handlers are intentionally retained as the compatibility layer so the first takeover step does not discard original capabilities. These controls are now opened from Youku management rather than the original Sip gear/FAB.
- The legacy `:settings` command now routes through the Youku settings event.
- This is the first visible takeover milestone, not a claim that every original setting has already been migrated to a purpose-built Youku control. The remaining feature-by-feature migration and browser regression work are still required.

### 第二十五轮：管理入口路由修复

- Worker 对 `/youku`、`/youku/` 以及 `/youku/...` 统一返回首页应用壳，同时保留浏览器中的管理 URL。
- 管理端启动器使用统一路径匹配，并显式使用 same-origin 凭据请求，确保会话 Cookie 可用于管理 API。
- 管理 API 异常会显示非登录类接口故障提示，便于区分密码未登录与后端不可用。
- 从首页 HTML 中移除原版齿轮入口和移动端 FAB；全局设置只通过 `/youku` 编辑工具栏的「全局设置」打开。
- 未更改 D1 数据库名称、binding、迁移结构、部署命令或已有数据库数据。
