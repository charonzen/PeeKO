# PeeKO 前端结构

`src/main.js` 组装桌面应用和原生接口。`src/services` 负责刷新状态、作品合并、标题整理、搜索及图片加载。`src/ui` 负责事件、焦点、动效和渲染生命周期。`src/components` 负责页面与可复用视图。

| 模块 | 职责 |
| --- | --- |
| `views.js` | 组装页面外壳，决定发现、收藏、订阅和设置页的内容 |
| `sidebar.js`、`window-toolbar.js` | 导航及标题栏，渲染页面操作和标题胶囊 |
| `poster-grid.js`、`post-card.js`、`empty-state.js` | 发现、收藏和搜索共用网格与卡片组件，页面各自决定空状态文案 |
| `favorite-button.js` | 卡片与详情共用收藏按钮模板、提示和无障碍状态 |
| `post-detail.js`、`source-menu.js`、`resource-timeline.js` | 详情弹窗、原微博来源菜单和资源时间线 |
| `settings-controls.js`、`settings-view.js`、`subscriptions-view.js` | 设置与订阅页面，共用设置行、分段选择器和按钮样式 |
| `search-view.js`、`ui/search-controller.js` | 搜索模板、输入和浮层生命周期，查询筛选由 `services/post-search.js` 负责 |
| `add-account-dialog.js`、`resource-picker.js` | 添加账号和资源选择，复用 `ui/panel-dialog.js` 的遮罩、焦点控制和开关动效 |

优先在现有组件中维护单一场景的代码。模板、交互或状态在多个页面重复，或者能形成独立的交互边界时，再考虑提取组件。

卡片列表使用 `ui/virtual-grid.js` 挂载可见范围，并用 `ui/reconcile.js` 保留键相同的节点。进度或通知只改变标题时，网格保留现有卡片。图片 URL 未变化时保留图片加载状态。`services/feed-controller.js` 统一管理刷新任务和标题胶囊通知，添加账号的过程提示仍在弹窗内更新。

`npm test` 检查数据和交互。`npm run perf` 检查标题通知更新时的卡片节点保留、DOM 更新时间及重复搜索耗时。DOM 基准不包含 WebKit 布局、绘制、图片解码和网络请求。`npm run desktop:build` 打包 macOS 应用。
