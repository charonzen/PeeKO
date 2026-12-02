import { selectFeedPosts, selectedFeedFilter, unreadFeedFilter } from '../services/feed-selection.js';
import { isFavorite } from '../services/works.js';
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
    const body = state.loading ? emptyState({ title:'正在加载…', className:'page-empty', loading:true }) : content;
    return `<div class="desktop-shell ${state.sidebarOpen ? '' : 'sidebar-collapsed'}">${sidebar(state)}${searchOverlay()}<div id="panelLayer" class="panel-layer" data-preserve-children="true"></div><div id="drawerLayer" class="panel-layer drawer-layer" data-preserve-children="true"></div><main id="workspace" class="workspace">${windowToolbar(state, title, count, actions)}<div id="workspaceScroll" class="workspace-scroll ui-scroll-edge-fades">${body}</div></main></div>`;
  }

  function feedView({ preserveCards = false } = {}) {
    const posts = selectFeedPosts(state);
    const filter = selectedFeedFilter(state);
    const unreadOnly = filter === unreadFeedFilter;
    const needsSubscriptions = state.accounts.length === 0;
    const needsLogin = !needsSubscriptions && !state.linkedAccount?.linked;
    const empty = posts.length ? '' : emptyState({
      title:unreadOnly && !needsLogin ? '没有未读更新' : filter && !needsLogin ? '该账号暂无更新' : needsSubscriptions ? '尚未订阅账号' : needsLogin ? '登录微博后查看内容' : '没有符合条件的内容',
      description:unreadOnly && !needsLogin ? '新收录和有更新的作品会显示在这里' : filter && !needsLogin ? '所选时间范围内暂无收录内容' : needsSubscriptions ? '导入示例账号，或在订阅页添加你关注的微博账号'
        : needsLogin ? '你的订阅已保存，登录后即可刷新内容' : '刷新后展示所选时间范围内含下载链接的原创微博',
      action:needsSubscriptions
        ? { id:'importExampleSubscriptions', label:'导入示例订阅', primary:true }
        : needsLogin ? { id:'loginWeiboButton', label:'登录微博', primary:true } : undefined,
    });
    const content = posterGrid({ id:'feedGrid', mode:'feed', posts, state, virtual, empty, preserve:preserveCards });
    return shell(content, '发现', String(posts.length));
  }

  function simpleView(type) {
    if (type === 'starred') {
      const posts = state.posts.filter(post => isFavorite(post, state.favorites));
      const content = posts.length
        ? posterGrid({ id:'starredGrid', mode:'starred', className:'favorites-grid', posts, state, virtual })
        : emptyState({ title:'还没有收藏', description:'点击海报上的书签按钮即可收藏', iconName:'bookmark', className:'page-empty' });
      return shell(content, '收藏', String(posts.length), 'starred');
    }
    const subscriptions = type === 'subscriptions';
    const content = subscriptions ? subscriptionsContent(state) : settingsContent(state);
    const pageClass = subscriptions ? ' subscriptions-page' : '';
    return shell(`<section class="settings-content settings-page${pageClass}">${content}</section>`,
      subscriptions ? '订阅' : '设置', subscriptions ? String(state.accounts.length) : '', subscriptions ? 'subscriptions' : 'settings');
  }

  return { feedView, simpleView, searchOverlay, searchResults, searchStatus };
}
