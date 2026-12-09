import test from 'node:test';
import assert from 'node:assert/strict';
import { parseHTML } from 'linkedom';
import { createVirtualGrids, visibleRows } from '../src/ui/virtual-grid.js';
import { visibleCoverTagCount } from '../src/ui/cover-tags.js';
import { createViews } from '../src/components/views.js';
import { renderInto } from '../src/ui/reconcile.js';

function fixture(mode = 'feed') {
  const { document, window } = parseHTML(`<div id="app"><main class="workspace-scroll"><section id="testGrid" class="poster-grid" data-virtual-grid="${mode}"></section></main></div>`);
  const root = document.querySelector('#app'), scroller = root.querySelector('main'), grid = root.querySelector('section');
  if (mode === 'search') scroller.className = 'search-results';
  const reads = new Set();
  const state = { posts: Array.from({ length: 1000 }, (_, id) => ({ id: String(id), get title() { reads.add(id); return `Movie ${id}`; }, poster: `https://example.com/${id}`, author: 'Alice' })), favorites: new Set(), query: '' };
  Object.defineProperty(scroller, 'clientHeight', { value: 900 });
  Object.defineProperty(grid, 'clientWidth', { value: 1096, writable: true });
  scroller.scrollTop = 0;
  scroller.getBoundingClientRect = () => ({ top: 0 });
  grid.getBoundingClientRect = () => ({ width:grid.clientWidth, top:60 - scroller.scrollTop });
  let hydrated = 0;
  const style = {
    maxCardWidth:240, rowGap:'12px', paddingLeft:'24px', paddingRight:'24px',
    getPropertyValue(name) { return name === '--poster-card-max-width' ? `${this.maxCardWidth}px` : ''; }
  };
  const controller = createVirtualGrids(root, { state, hydrate: () => hydrated++, Observer: null, requestFrame: () => 0, cancelFrame() {}, readStyle: () => style });
  return { root, grid, scroller, state, reads, controller, style, hydrated: () => hydrated, window };
}

test('1000 张卡片初次只创建可视区域和缓冲行，不读取屏幕外内容', () => {
  const { grid, reads, controller, hydrated } = fixture();
  controller.update();
  assert.equal(grid.querySelectorAll('.poster-card').length, 20);
  assert.ok([...reads].every(index => index < 20));
  const placeholder = grid.querySelector('#testGridBottom .virtual-placeholders span');
  assert.ok(placeholder);
  assert.equal(placeholder.closest('[aria-hidden]').getAttribute('aria-hidden'), 'true');
  assert.equal(grid.querySelectorAll('img').length, 20);
  controller.update();
  assert.equal(hydrated(), 1);
  controller.destroy();
});

test('滚动补入下一段、保留重叠卡片和已加载图片，末尾完整可达', () => {
  const { grid, scroller, controller } = fixture();
  controller.update();
  const card = grid.querySelector('[data-post-id="10"]'), image = card.querySelector('img');
  image.src = 'asset://loaded'; image.dataset.loaded = 'true'; image.classList.add('is-loaded');
  const insertBefore = grid.insertBefore;
  const movedCards = [];
  grid.insertBefore = function(node, before) {
    if (node.parentNode === this && node.matches?.('.poster-card')) movedCards.push(node);
    return insertBefore.call(this, node, before);
  };
  scroller.scrollTop = 684; controller.update();
  assert.deepEqual(movedCards, []);
  assert.equal(grid.querySelector('[data-post-id="10"]'), card);
  assert.equal(card.querySelector('img'), image);
  assert.equal(image.src, 'asset://loaded');
  assert.equal(grid.querySelector('[data-post-id="0"]'), null);
  assert.ok(grid.querySelector('#testGridTop'));
  scroller.scrollTop = 62400; controller.update();
  assert.ok(grid.querySelector('[data-post-id="999"]'));
  assert.equal(grid.querySelector('#testGridBottom'), null);
  assert.ok(grid.querySelectorAll('.poster-card').length <= 30);
  controller.destroy();
});

test('侧栏改变容器宽度后从四列重排为五列，占位高度采用实际的小数列宽', () => {
  const { grid, controller } = fixture();
  grid.clientWidth = 1020;
  controller.update();
  assert.equal(grid.querySelectorAll('.poster-card').length, 16);
  assert.equal(parseFloat(grid.querySelector('#testGridBottom').style.height), 89286);
  const retained = grid.querySelector('[data-post-id="10"]');
  grid.clientWidth = 1280;
  controller.update();
  assert.equal(grid.querySelectorAll('.poster-card').length, 20);
  assert.equal(grid.querySelector('[data-post-id="10"]'), retained);
  assert.ok(Math.abs(parseFloat(grid.querySelector('#testGridBottom').style.height) - 71959.2) < .001);
  controller.destroy();
});

test('尺寸档位共用网格宽度，并按卡片宽度上限计算列数', () => {
  const { grid, style, controller } = fixture();
  grid.clientWidth = 1080;
  for (const [maxWidth, columns] of [[196, 6], [240, 5], [300, 4]]) {
    style.maxCardWidth = maxWidth;
    controller.update();
    assert.equal(grid.style.getPropertyValue('--poster-grid-columns'), String(columns));
  }
  grid.clientWidth = 720;
  style.maxCardWidth = 196;
  controller.update();
  assert.equal(grid.style.getPropertyValue('--poster-grid-columns'), '4');
  controller.destroy();
});

test('收藏及刷新数据更新正确补丁卡片，空列表切换由视图生成空状态', () => {
  const { grid, state, controller } = fixture();
  controller.update();
  const card = grid.querySelector('[data-post-id="10"]');
  state.favorites.add('10'); controller.update();
  assert.equal(grid.querySelector('[data-post-id="10"]'), card);
  assert.ok(card.querySelector('.favorite-button').classList.contains('is-active'));
  state.posts = state.posts.map(post => post.id === '10' ? { ...post, title: 'Updated title' } : post);
  controller.update();
  assert.equal(card.querySelector('h2').textContent, 'Updated title');
  controller.destroy();
});

test('收藏和搜索共用窗口算法，查询改变时回到搜索顶部', () => {
  const favorite = fixture('starred');
  favorite.state.favorites.add('999'); favorite.controller.update();
  assert.equal(favorite.grid.querySelectorAll('.poster-card').length, 1);
  assert.ok(favorite.grid.querySelector('[data-post-id="999"]'));
  favorite.controller.destroy();
  const search = fixture('search');
  search.state.query = 'Movie 99'; search.controller.update();
  assert.equal(search.grid.querySelectorAll('.poster-card').length, 11);
  search.scroller.scrollTop = 1000;
  search.state.query = 'Movie 1'; search.controller.update();
  assert.equal(search.scroller.scrollTop, 0);
  assert.ok(search.grid.querySelectorAll('.poster-card').length <= 25);
  search.controller.destroy();
});

test('窗口行数覆盖空列表、负滚动位置、列数变化和数据缩减', () => {
  const metrics = { columns: 5, step: 300, top: -60, height: 960 };
  assert.deepEqual(visibleRows(1000, metrics), { start: 0, end: 20, before: 0, after: 58800 });
  const middle = visibleRows(1000, { ...metrics, top: 30000 });
  assert.equal(middle.before + (middle.end - middle.start) / 5 * 300 + middle.after, 60000);
  assert.deepEqual(visibleRows(0, metrics), { start: 0, end: 0, before: 0, after: 0 });
  assert.deepEqual(visibleRows(8, { ...metrics, columns: 3, top: 99999 }), { start: 6, end: 8, before: 600, after: 0 });
});

test('搜索经过空结果后恢复相同查询，重新挂载对应卡片', () => {
  const { grid, state, controller } = fixture('search');
  state.query = 'Movie 99'; controller.update();
  grid.removeAttribute('data-virtual-grid');
  grid.innerHTML = '<div class="search-empty">没有找到相关内容</div>';
  state.query = 'nothing'; controller.update();
  grid.dataset.virtualGrid = 'search';
  state.query = 'Movie 99'; controller.update();
  assert.equal(grid.querySelectorAll('.poster-card').length, 11);
  assert.equal(grid.querySelector('.search-empty'), null);
  controller.destroy();
});

test('虚拟视图不生成完整卡片模板，仍展示总数并正确生成空状态', () => {
  const { state } = fixture();
  Object.assign(state, { route: 'feed', sidebarOpen: true, accounts: [], columns: 5 });
  const views = createViews(state, { virtual: true });
  assert.match(views.feedView(), /title-count">1000</);
  assert.doesNotMatch(views.feedView(), /data-post-id/);
  state.posts = [];
  assert.match(views.feedView(), /登录微博，查看订阅更新/);
  assert.match(views.feedView(), /在 PeeKO 添加想追踪的微博账号/);
  assert.doesNotMatch(views.feedView(), /id="importExampleSubscriptions"/);
  state.accounts = [{ uid:'12345' }];
  state.linkedAccount = { linked:true, checkedAt:1, accessReady:false };
  assert.match(views.feedView(), /id="loginWeiboButton"[^>]*>继续登录/);
  state.accounts = [];
  state.linkedAccount.accessReady = true;
  assert.match(views.feedView(), /id="importExampleSubscriptions"/);
  assert.match(views.feedView(), /id="addAccountButton"/);
});

test('发现页原地完成登录引导、导入、同步和重试', () => {
  const { root, state } = fixture();
  Object.assign(state, { route:'feed', accounts:[], posts:[], notificationOffer:true, notificationPermission:'prompt' });
  const views = createViews(state);
  const render = () => renderInto(root, views.feedView());
  render();
  const empty = root.querySelector('#feedGrid .empty-state');
  assert.ok(empty.querySelector('#loginWeiboButton'));
  assert.equal(root.querySelector('#notificationOnboarding'), null);
  state.linkedAccount = { linked:true, accessReady:true };
  render();
  assert.equal(root.querySelector('#feedGrid .empty-state'), empty);
  assert.ok(empty.querySelector('#importExampleSubscriptions'));
  assert.ok(empty.querySelector('#addAccountButton'));
  state.importingExampleInDiscovery = true;
  render();
  assert.match(empty.textContent, /正在导入示例订阅/);
  assert.equal(empty.getAttribute('role'), 'status');
  state.accounts = [{ uid:'12345' }];
  state.importingExampleInDiscovery = false;
  state.refreshing = true;
  render();
  assert.match(empty.textContent, /正在同步订阅/);
  assert.match(empty.querySelector('#firstSyncProgress').textContent, /正在验证微博连接/);
  state.refreshing = false;
  state.feedRefreshFailed = true;
  render();
  assert.match(empty.textContent, /订阅已保存，同步未完成/);
  assert.equal(empty.querySelector('#retryFeedRefresh').textContent, '重试同步');
  state.posts = [{ id:'first', title:'第一部作品', poster:'/example.png' }];
  state.lastRefreshAt = '2026-12-08';
  state.busy = 'refresh';
  render();
  assert.equal(root.querySelector('#notificationOnboarding'), null);
  state.busy = '';
  render();
  assert.ok(root.querySelector('#feedGrid .poster-card'));
  assert.equal(root.querySelector('#feedGrid .empty-state'), null);
  const offer = root.querySelector('#notificationOnboarding');
  assert.equal(offer.nextElementSibling.id, 'feedGrid');
  assert.ok(offer.querySelector('#skipNotificationOnboarding'));
  assert.ok(offer.querySelector('#enableSystemNotifications'));
});

test('收藏页虚拟搜索在取消收藏后重新筛选，切回发现页恢复全部搜索范围', () => {
  const { state, controller, grid, scroller } = fixture('search');
  state.route = 'starred'; state.query = 'Movie';
  state.posts[0].memberIds = ['legacy'];
  state.favorites = new Set(['legacy', '2']);
  controller.update();
  assert.deepEqual([...grid.querySelectorAll('.poster-card')].map(node => node.dataset.postId), ['0', '2']);
  scroller.scrollTop = 50;
  state.favorites.delete('legacy'); controller.update();
  assert.equal(scroller.scrollTop, 50);
  assert.deepEqual([...grid.querySelectorAll('.poster-card')].map(node => node.dataset.postId), ['2']);
  state.route = 'feed'; controller.update();
  assert.equal(grid.querySelectorAll('.poster-card').length, 20);
  controller.destroy();
});

test('封面标签使用各自内容宽度，只有溢出时才预留省略号', () => {
  assert.equal(visibleCoverTagCount([31, 38, 27], 104, 4, 19), 3);
  assert.equal(visibleCoverTagCount([31, 38, 27], 100, 4, 19), 2);
  assert.equal(visibleCoverTagCount([31, 38, 27], 70, 4, 19), 1);
});
