import { createNotificationPreferences } from './services/notification-preferences.js';
import { currentLanguage, loadLanguage, setLanguage, t } from './services/language.js';
import { titleLineHtml } from './components/window-toolbar.js';
import { panelMarkup } from './components/panel-markup.js';
import { createPanelDialog } from './ui/panel-dialog.js';
import { createTheme } from "./services/theme.js";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { createPostDetail } from "./components/post-detail.js";
import { animateFavoriteButton } from "./components/favorite-button.js";
import { createSourceMenu } from "./components/source-menu.js";
import { createLayoutPopover } from "./components/layout-popover.js";
import { createWorkDetailsLoader } from './services/work-details-cache.js';
import { createAboutSettings } from './components/about-settings.js';
import { createDeepSeekSettings } from './components/deepseek-settings.js';
import { createRefreshProgress, formatCollectionProgress } from "./services/collection-progress.js";
import { createFeedController } from "./services/feed-controller.js";
import { createTitleMotion } from "./ui/title-motion.js";
import { createWeiboDrawer } from "./components/weibo-drawer.js";
import { createAddAccountDialog } from "./components/add-account-dialog.js";
import { isFavorite } from "./services/works.js";
import { clearWorkUpdate, countUnreadWorks, loadWorkUpdates, saveWorkUpdates, workNotice } from './services/work-updates.js';
import { invoke, isTauri } from "@tauri-apps/api/core";
import { hydratePosters, resolvePosterSource, resolvePosterTint } from "./services/posters.js";
import { createDesktopWatcher } from "./services/watcher.js";

import { createSearchController } from "./ui/search-controller.js";
import { createSlidingIndicators } from './ui/sliding-indicators.js';
import { createAppEvents } from "./ui/events.js";
import { createTooltip } from "./ui/tooltip.js";
import { createPageMotion } from "./ui/page-motion.js";
import { createSidebarMotion } from "./ui/sidebar-motion.js";
import { createVirtualGrids } from "./ui/virtual-grid.js";
import { renderInto } from "./ui/reconcile.js";
if (isTauri() && navigator.userAgent.includes('Macintosh')) {
  document.documentElement.setAttribute('data-window-material', '');
}
const state = { route: "feed", query: "", searchOpen: false, posts: [], accounts: [], linkedAccount: null, busy: "", titleNotice: "", titleNoticeError: false, loading: true, refreshing: false, sidebarOpen: true, favorites: new Set(), updateRange: 60, refreshHours: 6, addingAccount: false };
state.language = loadLanguage(window.localStorage);
document.documentElement.lang = currentLanguage();
state.workUpdates = loadWorkUpdates(window.localStorage);
let previewWorkUpdates = false;
import { createViews } from "./components/views.js";
const {feedView,simpleView,starredContent,searchOverlay,searchResults,searchStatus} = createViews(state, { virtual: true });
const app = document.querySelector("#app");
const slidingIndicators = createSlidingIndicators(app);
const tooltips = createTooltip();
const sourceMenu = createSourceMenu({ root:app, openUrl:openDownload, beforeOpen:tooltips.hide });
const pageMotion = createPageMotion(app);
const titleMotion = createTitleMotion(app);
const virtualGrids = createVirtualGrids(app, { state, hydrate: hydratePosters });
const layoutPopover = createLayoutPopover({
  root:app, storage:window.localStorage,
  onSizeChange:virtualGrids.update,
  onTagsChange:virtualGrids.remeasureTags,
  beforeOpen:tooltips.hide
});
const sidebarMotion = createSidebarMotion(app, { state, beforeToggle() { layoutPopover.close(); sourceMenu.close(); tooltips.hide(); pageMotion.cancel(); }, onLayout: virtualGrids.update });
window.addEventListener('resize', pageMotion.cancel);
window.addEventListener("pagehide", () => { feed.dispose(); watcher.dispose(); layoutPopover.destroy(); sourceMenu.destroy(); tooltips.destroy(); titleMotion.destroy(); pageMotion.destroy(); sidebarMotion.destroy(); virtualGrids.destroy(); slidingIndicators.destroy(); accountDialog.destroy({ focus: false }); window.removeEventListener('resize', pageMotion.cancel); }, { once: true });

function saveUpdates(updates) {
  if (updates.size === state.workUpdates.size && [...updates].every(([id, status]) => state.workUpdates.get(id) === status)) return;
  state.workUpdates = updates;
  if (!previewWorkUpdates) saveWorkUpdates(window.localStorage, updates);
}

let menuBarCount;
let menuBarSync = Promise.resolve();
function syncMenuBarCount() {
  if (previewWorkUpdates) return;
  const count = countUnreadWorks(state.posts, state.workUpdates);
  if (count === menuBarCount) return;
  menuBarCount = count;
  menuBarSync = menuBarSync.then(() => invoke('set_unread_work_count', { count })).catch(error => {
    if (menuBarCount === count) menuBarCount = undefined;
    console.warn('无法同步 PeeKO 菜单栏未读数字', error);
  });
}

function clearUnread() {
  if (!state.workUpdates.size) return;
  saveUpdates(new Map());
  syncMenuBarCount();
  notify('已清除未读');
}

const feed = createFeedController({ state, getWatcher:() => watcher, render, invoke, saveUpdates });
const { notify, task, refresh } = feed;
const fetchDoubanDetail = createWorkDetailsLoader((work, { refresh }) => invoke('lookup_douban_detail', { work, refreshRating:refresh }));
const fetchImdbRating = createWorkDetailsLoader(work => invoke('lookup_imdb_rating', { work }), {
  cacheable:rating => rating?.score != null,
});
function applyState(raw) {
  if (raw.contentRangeDays !== state.updateRange) {
    fetchDoubanDetail.clear();
    fetchImdbRating.clear();
  }
  feed.applyState(raw);
  syncMenuBarCount();
}
const firstSync = createRefreshProgress();
let firstSyncTimer;
let firstSyncStartedAt;
function updateFirstSyncCopy() {
  if (!state.refreshing) {
    clearInterval(firstSyncTimer);
    firstSyncTimer = undefined;
    return;
  }
  const accountIndex = Math.floor((Date.now() - firstSyncStartedAt) / 2000);
  const text = firstSync.text(accountIndex);
  if (state.firstSyncProgress === text) return;
  state.firstSyncProgress = text;
  const line = app.querySelector('#firstSyncProgress');
  if (line) line.textContent = text;
}

const watcher = createDesktopWatcher({
  onChange: applyState,
  onAutomaticRefresh: () => previewWorkUpdates || state.busy || state.loading || state.installingAppUpdate ? false : refresh(true, true),
  onProgress(progress) {
    if (state.busy === "add") {
      state.progress = formatCollectionProgress(progress);
      if (progress.stage === "profile") accountDialog.setAvatar(progress.avatar);
      accountDialog.sync();
    } else if (state.refreshing && !state.posts.length) {
      firstSync.update(progress);
      if (progress.stage === 'refresh-start') {
        firstSyncStartedAt = Date.now();
        firstSyncTimer ??= setInterval(updateFirstSyncCopy, 500);
        updateFirstSyncCopy();
      }
    } else if (state.refreshing && !progress.stage) {
      state.progress = `正在检测「${progress.screenName || progress.uid}」`;
      render();
    }
  }
});
function render() {
  layoutPopover.close();
  sourceMenu.close();
  tooltips.hide();
  sidebarMotion.cancel();
  const top = document.querySelector('.workspace-scroll')?.scrollTop || 0;
  renderInto(app, state.route === "feed" ? feedView() : simpleView(state.route));
  const workspace = app.querySelector('.workspace');
  const scroll = workspace?.querySelector('.workspace-scroll');
  if (scroll) scroll.scrollTop = top;
  bindEvents();
  slidingIndicators.update();
  workspace?.toggleAttribute('inert', state.searchOpen);
  virtualGrids.update();
  hydratePosters();
  pageMotion.update(state.route, { loading: state.loading });
  accountDialog.sync();
  weiboDrawer.sync();
  unlinkDialog.sync();
  postDetail.sync();
  deepSeek.sync();
  about.sync();
  titleMotion.update();
}

const postDetail = createPostDetail({ root:app, hydrate:hydratePosters, resolvePosterTint,
  isSaved:post => isFavorite(post, state.favorites),
  fetchDoubanDetail,
  fetchImdbRating,
  canSearchDouban:() => state.deepSeekStatus === 'bound',
  closeSources:() => sourceMenu.close(true),
  beforeOpen() { sourceMenu.close(); tooltips.hide(); } });
function openDetail(id, card) {
  const post = state.posts.find(item => item.id === id);
  if (!post) return;
  const notice = workNotice(post, state.workUpdates);
  if (postDetail.open(post, card, { hasUpdate: notice === 'updated' }) && notice) {
    saveUpdates(clearWorkUpdate(post, state.workUpdates));
    syncMenuBarCount();
    render();
  }
}
async function openDownload(url, trigger) {
  if (!url) return;
  if (trigger?.hasAttribute('data-weibo-source') && /^https:\/\/(?:www\.|m\.)?weibo\.(?:com|cn)\//i.test(url)) {
    tooltips.hide();
    weiboDrawer.open({ url, returnFocus:trigger });
    return;
  }
  try { await invoke("open_external", { url }); } catch { window.open(url, "_blank", "noopener"); }
}

const search = createSearchController({ state, searchOverlay, searchResults, searchStatus, hydratePosters, openDetail, openDownload, toggleFavorite, updateGrids: virtualGrids.update, closeSources:sourceMenu.close,
  interpretQuery:query => invoke('interpret_work_search', { query, currentYear:new Date().getFullYear() }),
  matchRegions:(regions, works) => invoke('match_work_regions', { regions, works }) });
function toggleFavorite(id) {
  return task('favorite', async () => {
    const post = state.posts.find(item => item.id === id);
    if (!post) return;
    const selected = !isFavorite(post, state.favorites);
    try {
      for (const memberId of post.memberIds || [id]) {
        await invoke('set_favorite', { id: memberId, selected });
        if (selected) state.favorites.add(memberId); else state.favorites.delete(memberId);
      }
    } finally {
      await updateFavoritePresentation(post);
    }
  });
}

async function updateFavoritePresentation(post) {
  const saved = isFavorite(post, state.favorites);
  const effects = [...app.querySelectorAll('[data-favorite-id]')]
    .filter(button => button.dataset.favoriteId === post.id && button.getAttribute('aria-pressed') !== String(saved))
    .map(button => animateFavoriteButton(button, saved));
  if (state.route !== 'starred') return;
  if (!saved) await Promise.all(effects);
  if (state.route !== 'starred') return;

  const posts = state.posts.filter(item => isFavorite(item, state.favorites));
  const scroll = app.querySelector('#workspaceScroll');
  const hasGrid = Boolean(scroll.querySelector('#starredGrid'));
  if (hasGrid !== Boolean(posts.length)) renderInto(scroll, starredContent(posts));

  const viewport = app.querySelector('.window-title:not(.has-status) .title-viewport');
  if (viewport) {
    const count = String(posts.length);
    viewport.dataset.titleCount = count;
    viewport.dataset.titleHtml = titleLineHtml(t(viewport.dataset.titlePage), count);
    titleMotion.update();
  }
  virtualGrids.update('starred');
  if (state.searchOpen) search.updateResults();
}

const weiboDrawer = createWeiboDrawer({
  root:app, invoke, notify,
  onClose() {
    if (!state.busy) {
      void task('connection', () => watcher.engine.checkWeiboLink());
    }
  }
});
const accountDialog = createAddAccountDialog({ root: app, state, render, task, engine: watcher.engine, notify, resolveAvatar: resolvePosterSource, beforeOpen: tooltips.hide });
const about = createAboutSettings({ root: app, state, render, invoke, notify, openDownload, storage:window.localStorage });
const deepSeek = createDeepSeekSettings({ root:app, state, render, task, invoke, notify });
const mainWindow = getCurrentWindow();
const theme = createTheme({
  root:document.documentElement, storage:window.localStorage, system:window.matchMedia('(prefers-color-scheme: dark)'),
  applyWindow(mode) { void mainWindow.setTheme(mode).catch(() => {}); },
  onChange(value) { state.theme = value; render(); }
});
state.theme = theme.preference;
window.addEventListener('pagehide', theme.dispose, { once:true });
async function importSubscriptions(example = false) {
  if (state.busy) return;
  const fromDiscovery = example && state.route === 'feed';
  if (fromDiscovery) state.feedFilter = '';
  let shouldRefresh = false;
  state.importingExampleInDiscovery = fromDiscovery;
  try {
    await task('import', async () => {
      const result = await invoke(example ? 'import_example_subscriptions' : 'import_subscriptions');
      if (!result) return;
      applyState(result.state);
      const parts = [`导入 ${result.added} 个订阅`];
      if (result.skipped) parts.push(`跳过 ${result.skipped} 个重复账号`);
      notify(parts.join('，'));
      shouldRefresh = example && (result.added > 0 || (fromDiscovery && !state.posts.length))
        && state.linkedAccount?.linked && state.linkedAccount.accessReady;
    });
  } finally {
    state.importingExampleInDiscovery = false;
  }
  if (shouldRefresh) await syncFirstContent();
  else if (fromDiscovery) render();
}
function exportSubscriptions() {
  return task('export', async () => {
    if (await invoke('export_subscriptions')) notify('订阅列表已导出');
  });
}

const notifications = createNotificationPreferences({ state, storage:window.localStorage, invoke, render, notify });
app.addEventListener('click', event => {
  if (event.target.closest('#enableSystemNotifications:not(:disabled)')) void notifications.enable();
  if (event.target.closest('#skipNotificationOnboarding:not(:disabled)')) notifications.skip();
});

const unlinkDialog = createPanelDialog({ root:app });
function confirmWeiboUnlink() {
  tooltips.hide();
  unlinkDialog.open(panelMarkup({ labelledBy:'unlinkWeiboTitle', content:`
    <div class="ui-panel-card ui-dialog-content">
      <header class="ui-panel-header"><h2 id="unlinkWeiboTitle">${t('解除微博关联？')}</h2></header>
      <p class="settings-dialog-description">${t('自动刷新将暂停，订阅、收藏和已收录内容会保留。')}</p>
      <footer class="connection-actions">
        <button class="secondary-button" type="button" data-close-dialog>${t('取消')}</button>
        <button class="secondary-button destructive-button" type="button" id="confirmWeiboUnlink">${t('解除关联')}</button>
      </footer>
    </div>` }), {
    focus:'[data-close-dialog]', returnFocus:() => app.querySelector('#accountMore') || app.querySelector('#loginWeiboButton'), onDismiss:() => unlinkDialog.close(),
  });
  unlinkDialog.element?.querySelector('#confirmWeiboUnlink')?.addEventListener('click', async () => {
    if (state.busy) return;
    await task('connection', async () => {
      await invoke('clear_weibo_session');
      await watcher.engine.unlinkWeibo();
      notify(t('已解除微博关联'));
    });
    await unlinkDialog.close();
  }, { once:true });
}

const bindEvents = createAppEvents({ app, state, render, search, task, watcher, notify, refresh, clearUnread, initialize, openDownload, openDetail, changeTheme:theme.set, changeLanguage(value) {
  state.language = setLanguage(value, window.localStorage);
  document.documentElement.lang = currentLanguage();
  render();
}, changeNotificationMode:notifications.changeMode, toggleFavorite, toggleSidebar: sidebarMotion.toggle, openAddAccount() {
  if (state.route === 'feed') {
    state.route = 'subscriptions';
    state.query = '';
  }
  accountDialog.open();
}, openWeiboDrawer:weiboDrawer.open, unlinkWeibo:confirmWeiboUnlink, importSubscriptions, importExampleSubscriptions:() => importSubscriptions(true), exportSubscriptions, deepSeek, beforeNavigate() { about.close(); unlinkDialog.destroy(); weiboDrawer.destroy(); search.reset(); accountDialog.reset(); postDetail.close(); deepSeek.reset(); } });

async function syncFirstContent() {
  if (!state.accounts.length) return;
  const route = state.route;
  const hadContent = state.posts.length > 0;
  await refresh(true);
  if (!hadContent && state.posts.length && state.route === route && route === 'subscriptions') {
    state.route = 'feed';
    document.querySelector('#workspaceScroll').scrollTop = 0;
    render();
  }
}

let startupRefreshStarted = false;
async function initialize() {
  state.loading = true; render();
  try {
    previewWorkUpdates = await invoke('preview_work_updates').catch(() => false);
    const raw = await watcher.initialize();
    state.favorites = new Set(await invoke('list_favorites'));
    notifications.initialize(raw);
    applyState(raw);
    if (previewWorkUpdates) {
      const favorites = state.posts.filter(post => isFavorite(post, state.favorites));
      state.workUpdates = new Map([
        ...[...state.posts.slice(1, 3), ...favorites.slice(0, 2)].map(post => [post.id, 'updated']),
        ...state.posts.slice(0, 1).map(post => [post.id, 'new'])
      ]);
    }
    if (raw.migrationNotice && !raw.lastRefreshAt) notify(raw.migrationNotice, true);
  } catch (error) {
    notify(`无法加载本地数据：${error.message || error}`, true);
    return;
  }
  finally { state.loading = false; render(); }

  if (startupRefreshStarted || previewWorkUpdates) return;
  startupRefreshStarted = true;
  if (state.linkedAccount?.loginOpenedAt) await verifyWeiboLogin();
  else if (state.accounts.length && state.linkedAccount?.linked) await syncFirstContent();
}

window.addEventListener('languagechange', () => {
  if (state.language !== 'system') return;
  const previous = currentLanguage();
  setLanguage('system');
  if (previous === currentLanguage()) return;
  document.documentElement.lang = currentLanguage();
  render();
});
initialize();
void deepSeek.load();
void notifications.syncPermission();
invoke('window_controls_right').then(right => {
  if (Number.isFinite(right) && right > 0) document.documentElement.style.setProperty('--window-controls-right', `${right}px`);
}).catch(() => {});
async function verifyWeiboLogin() {
  let ready = false;
  await task('connection', async () => {
    const link = await watcher.engine.checkWeiboLink();
    ready = link.linked && link.accessReady;
    if (!ready) notify(t('微博连接未验证，请继续登录'), true);
  });
  if (ready && !state.posts.length) await syncFirstContent();
}

window.addEventListener('focus', async () => {
  void notifications.syncPermission();
  if (state.loading || state.busy) return;
  try {
    const raw = await watcher.engine.getState();
    applyState(raw);
    if (raw.linkedWeiboAccount?.loginOpenedAt) await verifyWeiboLogin();
  } catch (error) { notify(error.message || String(error), true); }
});
