import { createWorkspaceScroll } from './workspace-scroll.js';
import { bindToolbarMenu } from './toolbar-menu.js';
import { bindSettingsSelectMenus } from './settings-select-menu.js';

// Bind app controls with an explicit lifecycle; card actions use one delegated listener.
export function createAppEvents({ app, state, render, search, task, watcher, notify, refresh, clearUnread, initialize, openDownload, openDetail = () => {}, changeTheme = () => {}, changeLanguage, changeNotificationMode, toggleFavorite, toggleSidebar, openAddAccount, openWeiboDrawer, unlinkWeibo, importSubscriptions, importExampleSubscriptions, exportSubscriptions, deepSeek, beforeNavigate = () => {} }) {
app.addEventListener('click', event => {
  const button = event.target.closest('button');
  if (event.target.closest('#searchOverlay')) return;
  if (!button) {
    const card = event.target.closest('[data-post-id]');
    if (card) openDetail(card.dataset.postId, card);
    return;
  }
  if (button.disabled) return;
  if (button.dataset.downloadUrl) openDownload(button.dataset.downloadUrl);
  if (button.dataset.favoriteId) toggleFavorite(button.dataset.favoriteId);
});

app.addEventListener('keydown', event => {
  if (!event.target.matches('[data-post-id]') || !['Enter', ' '].includes(event.key)) return;
  event.preventDefault();
  openDetail(event.target.dataset.postId, event.target);
});

let eventBindings;
const scroll = createWorkspaceScroll(app.ownerDocument.defaultView);
function bindEvents() {
  eventBindings?.abort();
  eventBindings = new AbortController();
  const listen = (node, type, handler, options = {}) => node?.addEventListener(type, handler, { ...options, signal: eventBindings.signal });
  const workspace = document.querySelector('.workspace-scroll');
  const header = document.querySelector('.workspace > .titlebar');
  scroll.bind({ workspace, header, listen });
  document.querySelectorAll("[data-route]").forEach((button) => listen(button, "click", () => { scroll.stop(); beforeNavigate(); state.route = button.dataset.route; state.searchOpen = false; state.query = ""; render(); }));
  listen(app.querySelector('#feedAccountSelect'), 'change', event => {
    scroll.stop();
    state.feedFilter = event.currentTarget.value;
    if (workspace) workspace.scrollTop = 0;
    render();
  });
  listen(document.querySelector("#sidebarToggle"), "click", toggleSidebar);
  listen(document.querySelector("#searchToggle"), "click", search.open);
  search.bind();
  listen(document.querySelector("#addAccountButton"), "click", openAddAccount);
  bindToolbarMenu({ header, listen, actions:{ clearUnreadButton:clearUnread, importSubscriptions, exportSubscriptions } });
  bindToolbarMenu({ header:app.querySelector('.connection-actions'), listen, actions:{ unlinkWeiboButton:unlinkWeibo } });
  listen(document.querySelector('#deepSeekBind'), 'click', deepSeek?.open);
  listen(document.querySelector('#deepSeekUnbind'), 'click', deepSeek?.unbind);
  document.querySelectorAll('[data-remove-account]').forEach(button => listen(button, 'click', () => task('remove', async () => { await watcher.engine.removeAccount(button.dataset.removeAccount); notify('已删除订阅及其内容。'); })));
  listen(document.querySelector('#loginWeiboButton'), 'click', () => {
    if (state.route === 'settings' && state.linkedAccount?.accessReady && openWeiboDrawer) return openWeiboDrawer({});
    return task('login', () => watcher.engine.openWeiboLogin());
  });
  listen(document.querySelector("#checkConnectionButton"), "click", () => task('connection', async () => { const result = await watcher.engine.checkWeiboLink(); notify(result.accessReady ? '微博连接正常。' : result.linked ? `已登录，但接口暂不可用：${result.accessError}` : '尚未登录微博。', !result.accessReady); }));
  listen(document.getElementById('languageOptions'), 'change', event => changeLanguage?.(event.currentTarget.value));
  listen(document.getElementById('themeOptions'), 'change', event => changeTheme(event.currentTarget.value));
  listen(document.getElementById('notificationOptions'), 'change', event => changeNotificationMode(event.currentTarget.value));
  listen(document.getElementById('contentRangeOptions'), 'change', event => {
    const days = Number(event.currentTarget.value);
    return task('range', async () => { await watcher.engine.updateContentRange(days); notify('时间范围已更新'); });
  });
  listen(document.getElementById('refreshIntervalOptions'), 'change', event => {
    const hours = Number(event.currentTarget.value);
    return task('interval', async () => { await watcher.engine.updateRefreshInterval(hours); notify('刷新周期已更新'); });
  });
  const busy = state.busy && state.busy !== 'favorite';
  app.querySelectorAll('.settings-select').forEach(select => {
    select.disabled = select.id === 'feedAccountSelect'
      ? Boolean(state.titleNotice || busy)
      : Boolean(busy && select.id !== 'themeOptions');
  });
  listen(document.getElementById('retryFeedRefresh'), 'click', () => refresh());
  listen(document.querySelector("#refreshButton"), "click", () => refresh());
  listen(document.getElementById('importExampleSubscriptions'), 'click', importExampleSubscriptions);
  listen(document.querySelector('#retryInitialize'), 'click', initialize);
  document.querySelectorAll('[data-open-profile]').forEach(button => listen(button, 'click', () => openDownload(button.dataset.openProfile, button)));
  document.querySelectorAll('button:not([data-select-id])').forEach(button => { button.disabled = Boolean(busy && !button.dataset.route && !['dismissMessage', 'sidebarToggle', 'backToTop'].includes(button.id)); });
  bindSettingsSelectMenus({ app, workspace, signal:eventBindings.signal });
}

return bindEvents;
}
