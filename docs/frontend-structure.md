# PeeKO 前端结构

`src/main.js` 组装桌面应用和原生接口。`src/services` 负责刷新状态、作品合并、标题整理、搜索及图片加载。`src/ui` 负责事件、焦点、动效和渲染生命周期。`src/components` 负责页面与可复用视图。

| 模块 | 职责 |
| --- | --- |
| `views.js` | 组装页面外壳，决定发现、收藏、订阅和设置页的内容 |
| `sidebar.js`、`window-toolbar.js`、`icon-button.js` | 导航和标题栏复用图标按钮模板、提示和无障碍名称 |
| `poster-grid.js`、`post-card.js`、`empty-state.js` | 发现、收藏和搜索共用网格与卡片组件，页面各自决定空状态文案 |
| `favorite-button.js` | 卡片与详情共用收藏按钮模板、提示和无障碍状态 |
| `post-detail.js`、`source-menu.js`、`resource-timeline.js` | 详情弹窗、原微博与影视链接共用的菜单、资源时间轴 |
| `settings-controls.js`、`settings-view.js`、`subscriptions-view.js` | 设置与订阅页面，共用设置行、选择器、账号链接和状态按钮 |
| `ui/anchored-menu.js`、`ui/menu-motion.js`、`ui/toolbar-menu.js` | 账号筛选、设置下拉、来源和布局面板共用菜单定位与动效，工具栏菜单独立管理交互 |
| `ui/workspace-scroll.js`、`ui/title-motion.js` | 内容区滚动与回到顶部、标题胶囊宽度及文字过渡 |
| `search-view.js`、`ui/search-controller.js` | 搜索模板、输入和浮层生命周期，查询筛选由 `services/post-search.js` 负责 |
| `panel-markup.js`、`ui/panel-dialog.js` | 账号、DeepSeek、资源选择和影视详情共用弹窗结构、焦点管理和动效。账号和 DeepSeek 也复用浮动输入框和快捷键提示 |

优先在现有组件中维护单一场景的代码。模板、交互或状态在多个页面重复，或者能形成独立的交互边界时，再考虑提取组件。

浅色和深色的色板、字体族、字号、行高和字重集中在 `src/styles/theme.css`。玻璃材质的应用规则留在 `src/styles/glass.css`。桌面端和浏览器扩展的操作图标共用 `public/icons`，线条来源是 Untitled UI 的官方包 `@untitledui/icons@0.0.23`。搜索使用 SearchMd，回车使用 CornerDownLeft，收藏填充态沿用 Bookmark 的路径。PeeKO、DeepSeek 和豆瓣使用各自的品牌图形。

卡片列表使用 `ui/virtual-grid.js` 挂载可见范围，并用 `ui/reconcile.js` 保留键相同的节点。进度或通知只改变标题时，网格保留现有卡片。图片 URL 未变化时保留图片加载状态。`services/feed-controller.js` 统一管理刷新任务和标题胶囊通知，添加账号的过程提示仍在弹窗内更新。

`npm test` 检查数据和交互。`npm run perf` 检查标题通知更新时的卡片节点保留、DOM 更新时间及重复搜索耗时。DOM 基准不包含 WebKit 布局、绘制、图片解码和网络请求。同一个查询结果在模板和虚拟网格间共用。标签在卡片宽度、文字或字体加载状态改变时重新量测。`npm run desktop:build` 打包 macOS 应用。


## 影视资料匹配

作品详情把片名、原名、年份和季数交给原生服务。`src-tauri/src/work_identity.rs` 负责统一片名和季数的处理，并提供稳定的缓存键。

- 豆瓣候选排序、原站联想验证和 AI 提取结果的身份校验在 `douban/matching.rs`。网络检索及简介来源回退在 `douban/lookup.rs`，评分解析在 `douban/rating.rs`。
- IMDb 在 `imdb/matching.rs` 校验条目 ID 和搜索结果，优先使用已核实的豆瓣条目里的 IMDb ID。搜索回退按 IMDb 的全剧与发行年份规则判断。
- 缓存命中、评分到期后的重查及持久化在各来源的原生服务入口。前端继续负责展示，不参与判定作品身份。
