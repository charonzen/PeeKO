import { createTheme } from "./services/theme.js";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { createPostDetail } from "./components/post-detail.js";
import { createSourceMenu } from "./components/source-menu.js";
import { createLayoutPopover } from "./components/layout-popover.js";
import { createWorkDetailsLoader } from './services/work-details-cache.js';
import { createAboutSettings } from './components/about-settings.js';
import { createDeepSeekSettings } from './components/deepseek-settings.js';
import { formatCollectionProgress } from "./services/collection-progress.js";
import { createFeedController } from "./services/feed-controller.js";
import { createTitleMotion } from "./ui/title-motion.js";
import { createWeiboDrawer } from "./components/weibo-drawer.js";
import { createAddAccountDialog } from "./components/add-account-dialog.js";
import { isFavorite } from "./services/works.js";
import { clearWorkUpdate, countUnreadWorks, loadWorkUpdates, saveWorkUpdates, workNotice } from './services/work-updates.js';
import { createResourcePicker } from "./components/resource-picker.js";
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
state.workUpdates = loadWorkUpdates(window.localStorage);
const notificationKey = 'peeko.notificationMode';
const notificationModes = new Set(['all', 'favorites', 'off']);
const savedNotificationMode = window.localStorage.getItem(notificationKey);
state.notificationMode = notificationModes.has(savedNotificationMode) ? savedNotificationMode : 'all';
let previewWorkUpdates = false;
import { createViews } from "./components/views.js";
const {feedView,simpleView,searchOverlay,searchResults,searchStatus} = createViews(state, { virtual: true });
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
const watcher = createDesktopWatcher({
  onChange: applyState,
  onAutomaticRefresh: () => previewWorkUpdates || state.busy || state.loading ? false : refresh(true, true),
  onProgress(progress) {
    if (state.busy === "add") {
      state.progress = formatCollectionProgress(progress);
      if (progress.stage === "profile") accountDialog.setAvatar(progress.avatar);
      accountDialog.sync();
    } else if (state.busy === "refresh" && !progress.stage) {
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
  pickResources.sync();
  postDetail.sync();
  deepSeek.sync();
  titleMotion.update();
}

const postDetail = createPostDetail({ root:app, hydrate:hydratePosters, resolvePosterTint,
  isSaved:post => isFavorite(post, state.favorites),
  fetchDoubanDetail,
  fetchImdbRating,
  canSearchDouban:() => state.deepSeekStatus === 'bound',
  closeSources:() => sourceMenu.close(true),
  beforeOpen() { sourceMenu.close(); tooltips.hide(); pickResources.close(); } });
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
const pickResources = createResourcePicker({ open: openDownload, root:app });
function openResources(id, provider) {
  const post = state.posts.find(item => item.id === id);
  if (post) return pickResources(post, false, provider);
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

const search = createSearchController({ state, searchOverlay, searchResults, searchStatus, hydratePosters, openDetail, openResources, openDownload, toggleFavorite, updateGrids: virtualGrids.update, closeSources:sourceMenu.close,
  interpretQuery:query => invoke('interpret_work_search', { query, currentYear:new Date().getFullYear() }),
  matchRegions:(regions, works) => invoke('match_work_regions', { regions, works }) });
function toggleFavorite(id) {
  return task('favorite', async () => {
    const post = state.posts.find(item => item.id === id);
    if (!post) return;
    const selected = !isFavorite(post, state.favorites);
    for (const memberId of post.memberIds || [id]) {
      await invoke('set_favorite', { id: memberId, selected });
      if (selected) state.favorites.add(memberId); else state.favorites.delete(memberId);
    }
  });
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
createAboutSettings({ root: app, state, render, invoke, notify, openDownload });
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
  if (example) {
    state.route = 'subscriptions';
    state.query = '';
  }
  let shouldRefresh = false;
  await task('import', async () => {
    const result = await invoke(example ? 'import_example_subscriptions' : 'import_subscriptions');
    if (!result) return;
    applyState(result.state);
    const parts = [`导入 ${result.added} 个订阅`];
    if (result.skipped) parts.push(`跳过 ${result.skipped} 个重复账号`);
    notify(parts.join('，'));
    shouldRefresh = example && result.added > 0 && state.linkedAccount?.linked;
  });
  if (shouldRefresh) await refresh(true);
}
function exportSubscriptions() {
  return task('export', async () => {
    if (await invoke('export_subscriptions')) notify('订阅列表已导出');
  });
}

function changeNotificationMode(mode) {
  if (!notificationModes.has(mode) || mode === state.notificationMode) return;
  window.localStorage.setItem(notificationKey, mode);
  state.notificationMode = mode;
  notify('通知设置已更新');
}

const bindEvents = createAppEvents({ app, state, render, search, task, watcher, notify, refresh, clearUnread, initialize, openDownload, openResources, openDetail, changeTheme:theme.set, changeNotificationMode, toggleFavorite, toggleSidebar: sidebarMotion.toggle, openAddAccount: accountDialog.open, openWeiboDrawer:weiboDrawer.open, importSubscriptions, importExampleSubscriptions:() => importSubscriptions(true), exportSubscriptions, deepSeek, beforeNavigate() { weiboDrawer.destroy(); search.reset(); accountDialog.reset(); pickResources.close(); postDetail.close(); deepSeek.reset(); } });

let startupRefreshStarted = false;
async function initialize() {
  state.loading = true; render();
  try {
    previewWorkUpdates = await invoke('preview_work_updates').catch(() => false);
    const raw = await watcher.initialize();
    state.favorites = new Set(await invoke('list_favorites'));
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
  if (state.accounts.length && state.linkedAccount?.linked) {
    await refresh(true);
    if (state.linkedAccount?.screenName) return;
  }
  if (state.linkedAccount?.linked) {
    void task('connection', () => watcher.engine.checkWeiboLink());
  }
}

initialize();
void deepSeek.load();
invoke('window_controls_right').then(right => {
  if (Number.isFinite(right) && right > 0) document.documentElement.style.setProperty('--window-controls-right', `${right}px`);
}).catch(() => {});
window.addEventListener('focus', async () => {
  if (state.loading || state.busy) return;
  try {
    const raw = await watcher.engine.getState();
    applyState(raw);
    if (raw.linkedWeiboAccount?.loginOpenedAt) {
      let ready = false;
      await task('connection', async () => {
        const link = await watcher.engine.checkWeiboLink();
        ready = link.linked && link.accessReady;
      });
      if (ready && state.accounts.length && !state.posts.length) await refresh(true);
    }
  } catch (error) { notify(error.message || String(error), true); }
});
