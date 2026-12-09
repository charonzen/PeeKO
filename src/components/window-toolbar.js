import { t } from '../services/language.js';
import { feedOptionCounts, selectedFeedFilter, unreadFeedFilter } from '../services/feed-selection.js';
import { lastRefreshLabel } from './update-time.js';
import { actionButton, settingSelect } from './settings-controls.js';
import { escapeHtml } from './html.js';
import { icon } from './icons.js';
import { iconButton } from './icon-button.js';
import { layoutButton } from './layout-popover.js';

export function titleLineHtml(label, count) {
  return `<strong>${escapeHtml(label)}</strong>${count ? `<span class="title-count">${escapeHtml(count)}</span>` : ''}`;
}

export function windowToolbar(state, title, count, actions) {
  const status = t(state.titleNotice || (state.busy && state.busy !== "favorite" ? state.progress || ({ refresh:"正在检查微博连接", add:"正在添加账号…", connection:"正在检测微博连接…", deepseek:"正在验证 DeepSeek", deepseekUnbind:"正在解除 DeepSeek 绑定", remove:"正在删除订阅…", import:"正在导入订阅…", export:"正在导出订阅…" })[state.busy] || "正在保存…" : ""));
  const accounts = state.accounts || [];
  const filter = selectedFeedFilter(state);
  const labels = Object.fromEntries([['', t('全部')], [unreadFeedFilter, t('未读')], ...accounts.map(account =>
    [String(account.uid), account.screenName || `${t('微博用户')} ${account.uid}`])]);
  const pageLabel = actions === 'collection' && filter ? labels[filter] : t(title);
  const titleHtml = titleLineHtml(status || pageLabel, status ? "" : count);
  const viewport = `<div class="title-viewport" id="windowTitleViewport" data-title-page="${title}" data-title-filter="${escapeHtml(actions === 'collection' ? filter : '')}" data-title-count="${status ? '' : escapeHtml(count)}" data-preserve-children="true" data-title-html="${escapeHtml(titleHtml)}"><div class="title-line">${titleHtml}</div></div>`;
  const searchButton = iconButton({ id:'searchToggle', label:t('搜索'), glyph:'search' });
  const refreshButton = iconButton({
    id:'refreshButton', label:t('刷新'), glyph:'refresh', tooltip:lastRefreshLabel(state.lastRefreshAt),
    className:`icon-button toolbar-circle${state.refreshing ? ' is-loading' : ''}`,
  });
  const discoveryMenu = moreMenu('discovery', t('发现操作'),
    `<button id="clearUnreadButton" type="button">${icon('check-circle')}${t('清除未读')}</button>`);
  const subscriptionMenu = moreMenu('subscription', t('订阅操作'), `
    <button id="importSubscriptions" type="button">${icon('import-list')}${t('导入订阅')}</button>
    <button id="exportSubscriptions" type="button">${icon('export-list')}${t('导出订阅')}</button>
  `);
  const controls = {
    collection: searchButton + refreshButton + discoveryMenu,
    starred: searchButton,
    subscriptions: actionButton({ id:"addAccountButton", label:t("添加账号"), iconName:"plus", expanded:state.addingAccount, controls:"addAccountOverlay" })
      + subscriptionMenu,
    settings: ""
  }[actions];
  const leading = ['collection', 'starred'].includes(actions) ? layoutButton() : '';
  const titleContent = actions === 'collection' && !state.loading && accounts.length
    ? settingSelect({
      id:'feedAccountSelect', label:t('筛选订阅账号'),
      values:['', unreadFeedFilter, ...accounts.map(account => String(account.uid))],
      selected:filter, labels, counts:feedOptionCounts(state), triggerContent:viewport, triggerClass:'title-filter-trigger', align:'center',
    }) : viewport;
  const backToTop = iconButton({ id:'backToTop', label:t('回到顶部'), glyph:'arrow-up',
    className:'title-back-to-top', attributes:{ inert:true } });
  return `<header class="titlebar" data-tauri-drag-region="deep"><div class="toolbar-leading">${leading}</div>
    <div class="window-title${status ? " has-status" : ""}${state.titleNotice ? " has-notice" : ""}"${status ? ` role="${state.titleNoticeError ? "alert" : "status"}" aria-live="${state.titleNoticeError ? "assertive" : "polite"}" aria-label="${escapeHtml(status)}" title="${escapeHtml(status)}"` : ""}>${titleContent}${backToTop}</div>
    <div class="toolbar-actions">${controls}</div></header>`;
}

export function moreMenu(id, label, items) {
  return `<div class="toolbar-more">
    ${iconButton({ id:`${id}More`, label:t('更多'), glyph:'more',
      attributes:{ 'aria-expanded':'false', 'aria-controls':`${id}Menu`, 'data-toolbar-more':true } })}
    <div id="${id}Menu" class="anchored-popover toolbar-more-menu" role="group" aria-label="${label}" hidden>${items}</div>
  </div>`;
}
