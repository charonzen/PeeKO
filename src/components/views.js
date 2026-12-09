import { t } from '../services/language.js';
import { selectFeedPosts, selectedFeedFilter, unreadFeedFilter } from '../services/feed-selection.js';
import { isFavorite } from '../services/works.js';
import { notificationOnboarding } from './notification-settings.js';
import { emptyState } from './empty-state.js';
import { posterGrid } from './poster-grid.js';
import { createSearchView } from './search-view.js';
import { settingsContent } from './settings-view.js';
import { sidebar } from './sidebar.js';
import { subscriptionsContent } from './subscriptions-view.js';
import { windowToolbar } from './window-toolbar.js';

export function createViews(state, { virtual = false } = {}) {
  const { searchOverlay, searchResults, searchStatus } = createSearchView(state, { virtual });

  function shell(content, title, count = '', actions = 'collection') {
    const body = state.loading ? emptyState({ title:t('正在加载…'), className:'page-empty', loading:true }) : content;
    return `<div class="desktop-shell ${state.sidebarOpen ? '' : 'sidebar-collapsed'}">${sidebar(state)}${searchOverlay()}<div id="panelLayer" class="panel-layer" data-preserve-children="true"></div><div id="drawerLayer" class="panel-layer drawer-layer" data-preserve-children="true"></div><main id="workspace" class="workspace">${windowToolbar(state, title, count, actions)}<div id="workspaceScroll" class="workspace-scroll ui-scroll-edge-fades">${body}</div></main></div>`;
  }

  function feedView({ preserveCards = false } = {}) {
    const posts = selectFeedPosts(state);
    const filter = selectedFeedFilter(state);
    const unreadOnly = filter === unreadFeedFilter;
    const ready = state.linkedAccount?.linked && state.linkedAccount?.accessReady;
    const checking = state.busy === 'connection' || state.busy === 'login';
    let empty = '';
    if (!posts.length) {
      if (!state.posts.length && state.importingExampleInDiscovery) {
        empty = emptyState({ title:t('正在导入示例订阅…'), loading:true });
      } else if (!state.posts.length && state.refreshing && !filter) {
        empty = emptyState({
          title:t('正在同步订阅…'), loading:true,
          progress:state.firstSyncProgress || t('正在验证微博连接…'),
        });
      } else if (!state.posts.length && !ready) {
        empty = emptyState({
          title:t(checking ? '正在验证微博连接…' : '登录微博，查看订阅更新'),
          description:t(state.accounts.length ? '你的订阅已保存，连接微博后会同步内容' : '登录后，在 PeeKO 添加想追踪的微博账号，即可查看这些账号发布的影视资源。'),
          loading:checking,
          action:checking ? undefined : { id:'loginWeiboButton', label:t(state.linkedAccount?.checkedAt ? '继续登录' : '登录微博'), primary:true },
        });
      } else if (!state.accounts.length) {
        empty = emptyState({
          title:t('添加第一个订阅'),
          description:t('导入示例账号，快速查看更新，也可以添加你关注的账号'),
          action:{ id:'importExampleSubscriptions', label:t('导入示例订阅'), primary:true },
          secondaryAction:{ id:'addAccountButton', label:t('添加账号') },
        });
      } else if (!state.posts.length && !filter && state.feedRefreshFailed) {
        empty = emptyState({
          title:t('订阅已保存，同步未完成'),
          description:t('可以重试同步，或在订阅页查看已保存的账号'),
          action:{ id:'retryFeedRefresh', label:t('重试同步'), primary:true },
        });
      } else {
        empty = emptyState({
          title:t(unreadOnly ? '没有未读更新' : filter ? '该账号暂无更新' : '没有符合条件的内容'),
          description:t(unreadOnly ? '新收录和有更新的作品会显示在这里' : filter ? '所选时间范围内暂无收录内容' : '刷新后展示所选时间范围内含下载链接的原创微博'),
          loading:state.refreshing,
          action:!filter && !state.refreshing ? { id:'retryFeedRefresh', label:t('刷新') } : undefined,
        });
      }
    }
    const content = posterGrid({ id:'feedGrid', mode:'feed', posts, state, virtual, empty, preserve:preserveCards });
    return shell(notificationOnboarding(state, posts.length > 0) + content, '发现', String(posts.length));
  }

  function starredContent(posts) {
    return posts.length
      ? posterGrid({ id:'starredGrid', mode:'starred', className:'favorites-grid', posts, state, virtual })
      : emptyState({ title:t('还没有收藏'), description:t('点击海报上的书签按钮即可收藏'), iconName:'bookmark', className:'page-empty' });
  }

  function simpleView(type) {
    if (type === 'starred') {
      const posts = state.posts.filter(post => isFavorite(post, state.favorites));
      return shell(starredContent(posts), '收藏', String(posts.length), 'starred');
    }
    const subscriptions = type === 'subscriptions';
    const content = subscriptions ? subscriptionsContent(state) : settingsContent(state);
    const pageClass = subscriptions ? ' subscriptions-page' : '';
    return shell(`<section class="settings-content settings-page${pageClass}">${content}</section>`,
      subscriptions ? '订阅' : '设置', subscriptions ? String(state.accounts.length) : '', subscriptions ? 'subscriptions' : 'settings');
  }

  return { feedView, simpleView, starredContent, searchOverlay, searchResults, searchStatus };
}
