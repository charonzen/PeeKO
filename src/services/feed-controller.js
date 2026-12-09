import { t } from './language.js';
import { summarizeRefresh, refreshSummaryText } from './refresh-summary.js';
import { toDisplayPosts } from './watcher.js';
import { collectWorkUpdates, countUnreadWorks } from './work-updates.js';
import { isFavorite } from './works.js';
import { selectedFeedFilter } from './feed-selection.js';

export function createFeedController({ state, getWatcher, render, invoke, saveUpdates }) {
  let titleNoticeTimer;
  function applyState(raw) {
    const posts = toDisplayPosts(raw, getWatcher().engine);
    if (!state.loading && (state.busy === 'add' || state.busy === 'refresh')) {
      saveUpdates(collectWorkUpdates(state.posts, posts, state.workUpdates));
    }
    state.lastRefreshAt = raw.lastRefreshAt || null;
    state.accounts = raw.accounts || [];
    state.feedFilter = selectedFeedFilter(state);
    state.posts = posts;
    state.linkedAccount = raw.linkedWeiboAccount;
    state.updateRange = raw.contentRangeDays;
    state.refreshHours = raw.refreshIntervalHours;
    render();
  }

  function notify(message, error = false) {
    clearTimeout(titleNoticeTimer);
    state.titleNotice = String(message || '').trim().replace(/。/g, '；').replace(/[；.]+$/u, '');
    state.titleNoticeError = error;
    render();
    titleNoticeTimer = setTimeout(() => { state.titleNotice = ''; state.titleNoticeError = false; render(); }, error ? 5000 : 2200);
  }

  async function task(name, action) {
    if (state.busy) return;
    const renderTask = name !== 'favorite';
    if (renderTask) { clearTimeout(titleNoticeTimer); state.titleNotice = ''; state.titleNoticeError = false; state.progress = ''; }
    state.busy = name;
    state.refreshing = name === "refresh";
    if (state.refreshing) state.firstSyncProgress = '';
    if (renderTask) render();
    try { await action(); } catch (error) { notify(error.message || String(error), true); }
    finally { state.busy = ""; state.refreshing = false; state.progress = ''; if (renderTask) render(); }
  }

  async function refresh(automatic = false, scheduled = false) {
    if (automatic && (!state.accounts.length || !state.linkedAccount?.linked)) return;
    return task("refresh", async () => {
      if (!state.accounts.length) { notify("请先添加订阅账号。", true); return; }
      state.feedRefreshFailed = true;
      const link = await getWatcher().engine.checkWeiboLink();
      if (!link.linked || !link.accessReady) throw new Error(t("微博连接未验证，请重新登录后刷新"));
      const before = state.posts;
      const result = await getWatcher().engine.refreshAllAccounts();
      // The watcher already publishes the saved snapshot before refresh resolves.

      const changes = summarizeRefresh(before, state.posts);
      if (scheduled && state.notificationMode !== 'off' && (changes.added || changes.updated)) {
        const favoritesOnly = state.notificationMode === 'favorites';
        const posts = favoritesOnly ? state.posts.filter(post => isFavorite(post, state.favorites)) : state.posts;
        const { added, updated } = favoritesOnly ? summarizeRefresh(before, state.posts, posts) : changes;
        if (added || updated) {
          void invoke('report_work_changes', {
            added, updated, unread: countUnreadWorks(posts, state.workUpdates),
          }).catch(error => {
            console.warn('无法发送 PeeKO 作品更新通知', error);
          });
        }
      }
      const failed = result.diagnostics?.filter(item => item.error || (item.mblogs === 0 && item.tried?.some(attempt => attempt.error || /ok=-100/.test(attempt.response || "")))) || [];
      state.feedRefreshFailed = failed.length > 0;
      if (!failed.length) getWatcher().markRefreshed();
      notify(refreshSummaryText(changes, {
        unread:countUnreadWorks(state.posts, state.workUpdates), failed:failed.length,
      }), failed.length > 0);
    });
  }
  return { applyState, notify, task, refresh, dispose() { clearTimeout(titleNoticeTimer); } };
}
