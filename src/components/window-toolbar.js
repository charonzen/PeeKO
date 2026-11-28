import { lastRefreshLabel } from './update-time.js';
import { actionButton } from './settings-controls.js';
import { escapeHtml } from './html.js';
import { icon } from './icons.js';
import { layoutButton } from './layout-popover.js';

export function windowToolbar(state, title, count, actions) {
  const status = state.titleNotice || (state.busy && state.busy !== "favorite" ? state.progress || ({ refresh:"正在检查微博连接", add:"正在添加账号…", connection:"正在检测微博连接…", deepseek:"正在验证 DeepSeek", deepseekUnbind:"正在解除 DeepSeek 绑定", remove:"正在删除订阅…", import:"正在导入订阅…", export:"正在导出订阅…" })[state.busy] || "正在保存…" : "");
  const titleHtml = `<strong>${escapeHtml(status || title)}</strong>${!status && count ? `<span class="title-count">${count}</span>` : ""}`;
  const searchButton = `<button id="searchToggle" class="icon-button toolbar-circle" type="button" data-tooltip="搜索" aria-label="搜索">${icon("search")}</button>`;
  const refreshButton = `<button id="refreshButton" class="icon-button toolbar-circle ${state.refreshing ? "is-loading" : ""}" type="button" data-tooltip="${escapeHtml(lastRefreshLabel(state.lastRefreshAt))}" aria-label="刷新">${icon("refresh")}</button>`;
  const discoveryMenu = moreMenu('discovery', '发现操作',
    `<button id="clearUnreadButton" type="button">${icon('check-circle')}清除未读</button>`);
  const subscriptionMenu = moreMenu('subscription', '订阅操作', `
    <button id="importSubscriptions" type="button">${icon('import-list')}导入订阅</button>
    <button id="exportSubscriptions" type="button">${icon('export-list')}导出订阅</button>
  `);
  const controls = {
    collection: refreshButton + searchButton + discoveryMenu,
    starred: searchButton,
    subscriptions: actionButton({ id:"addAccountButton", label:"添加账号", iconName:"plus", expanded:state.addingAccount, controls:"addAccountOverlay" })
      + subscriptionMenu,
    settings: ""
  }[actions];
  const leading = ['collection', 'starred'].includes(actions) ? layoutButton() : '';
  const backToTop = `<button id="backToTop" class="title-back-to-top" type="button" aria-label="回到顶部" data-tooltip="回到顶部" inert>${icon("arrow-up")}</button>`;
  return `<header class="titlebar" data-tauri-drag-region="deep"><div class="toolbar-leading">${leading}</div>
    <div class="window-title${status ? " has-status" : ""}${state.titleNotice ? " has-notice" : ""}"${status ? ` role="${state.titleNoticeError ? "alert" : "status"}" aria-live="${state.titleNoticeError ? "assertive" : "polite"}" aria-label="${escapeHtml(status)}" title="${escapeHtml(status)}"` : ""}><div class="title-viewport" data-title-page="${title}" data-preserve-children="true" data-title-html="${escapeHtml(titleHtml)}"><div class="title-line">${titleHtml}</div></div>${backToTop}</div>
    <div class="toolbar-actions">${controls}</div></header>`;
}

function moreMenu(id, label, items) {
  return `<div class="toolbar-more">
    <button id="${id}More" class="icon-button toolbar-circle" type="button" aria-label="更多" aria-expanded="false" aria-controls="${id}Menu" data-tooltip="更多" data-toolbar-more>${icon('more')}</button>
    <div id="${id}Menu" class="anchored-popover toolbar-more-menu" role="group" aria-label="${label}" hidden>${items}</div>
  </div>`;
}
