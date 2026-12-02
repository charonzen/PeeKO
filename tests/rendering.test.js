import test from 'node:test';
import assert from 'node:assert/strict';
import { parseHTML } from 'linkedom';
import { renderInto } from '../src/ui/reconcile.js';
import { createViews } from '../src/components/views.js';
import { createPosterLoader } from '../src/services/poster-loader.js';

const fixture = () => {
  const { document } = parseHTML('<html><body><div id="app"></div></body></html>');
  const state = { route: 'feed', sidebarOpen: true, query: '', posts: Array.from({ length: 200 }, (_, i) => ({ id: String(i), title: `Movie ${i}`, poster: `https://example.com/${i}`, author: 'Alice' })), accounts: [], favorites: new Set(), columns: 5 };
  return { document, root: document.getElementById('app'), state, views: createViews(state) };
};

test('收藏、通知和刷新状态更新保留卡片、已加载图片及滚动容器', () => {
  const { root, state, views } = fixture();
  renderInto(root, views.feedView());
  const workspace = root.querySelector('.workspace');
  const cards = [...root.querySelectorAll('.poster-card')];
  const image = cards[0].querySelector('img');
  image.src = 'asset://cached'; image.dataset.loaded = 'true'; image.classList.add('is-loaded');
  const scroller = workspace.querySelector('.workspace-scroll');
  scroller.scrollTop = 420;
  state.favorites.add('0'); state.titleNotice = '已收藏'; state.busy = 'refresh';
  renderInto(root, views.feedView());
  assert.equal(root.querySelector('.workspace'), workspace);
  assert.equal(workspace.querySelector('.workspace-scroll'), scroller);
  assert.equal(scroller.scrollTop, 420);
  assert.deepEqual([...root.querySelectorAll('.poster-card')], cards);
  assert.equal(image.getAttribute('src'), 'asset://cached');
  assert.ok(image.classList.contains('is-loaded'));
  assert.ok(cards[0].querySelector('.favorite-button').classList.contains('is-active'));
});

test('排序、删除及新增内容以 ID 更新，海报地址变更才清除图片状态', () => {
  const { root, state, views } = fixture(); renderInto(root, views.feedView());
  const card = root.querySelector('[data-post-id="1"]');
  state.posts = [state.posts[1], { ...state.posts[0], id: 'new' }]; renderInto(root, views.feedView());
  assert.equal(root.querySelector('.poster-card'), card);
  assert.equal(root.querySelectorAll('.poster-card').length, 2);
  const image = card.querySelector('img'); image.src = 'asset://old'; image.dataset.loaded = 'true'; image.classList.add('is-loaded');
  state.posts[0].poster = 'https://example.com/changed'; renderInto(root, views.feedView());
  assert.equal(image.getAttribute('src'), null); assert.equal(image.hasAttribute('data-loaded'), false);
  assert.ok(!image.classList.contains('is-loaded'));
});

test('相同海报合并并发请求，重复 hydrate 不重复加载', async () => {
  const { document } = fixture(); document.body.innerHTML = '<img class="poster-image" data-poster-url="same"><img class="poster-image" data-poster-url="same">';
  let requests = 0;
  const loader = createPosterLoader({ Observer: null, resolveSource: async () => { requests++; return 'asset://same'; } });
  loader.hydrate(document); loader.hydrate(document); await loader.settled();
  assert.equal(requests, 1);
  assert.deepEqual([...document.querySelectorAll('img')].map(img => img.src), ['asset://same', 'asset://same']);
});

test('滚回已加载的海报时复用图片来源，跳过重复淡入', async () => {
  const { document } = fixture();
  const loader = createPosterLoader({ Observer:null, resolveSource:async () => 'asset://same' });
  const mount = async () => {
    document.body.innerHTML = '<img class="poster-image" data-poster-url="same">';
    const image = document.body.firstElementChild;
    loader.hydrate(document.body);
    await loader.settled();
    image.dispatchEvent(new document.defaultView.Event('load'));
    assert.ok(image.classList.contains('is-loaded'));
    return image;
  };
  assert.equal((await mount()).classList.contains('is-loaded-without-fade'), false);
  assert.equal((await mount()).classList.contains('is-loaded-without-fade'), true);
  loader.dispose();
});

test('观察器只创建一次，清理移除的节点，销毁时断开', () => {
  const { document } = fixture(); document.body.innerHTML = '<img class="poster-image" data-poster-url="one">';
  let created = 0, disconnected = 0; const watched = new Set();
  class Observer { constructor() { created++; } observe(node) { watched.add(node); } unobserve(node) { watched.delete(node); } disconnect() { disconnected++; watched.clear(); } }
  const loader = createPosterLoader({ Observer, resolveSource: async url => url });
  loader.hydrate(document); loader.hydrate(document); assert.equal(created, 1); assert.equal(watched.size, 1);
  document.querySelector('img').remove(); loader.hydrate(document); assert.equal(watched.size, 0);
  loader.dispose(); assert.equal(disconnected, 1);
});

test('搜索内容按文本转义，结果更新保留匹配的卡片', () => {
  const { root, state, views } = fixture(); state.searchOpen = true; state.query = 'Movie';
  state.posts[0].title = '<script>Movie</script>';
  renderInto(root, views.searchOverlay()); const card = root.querySelector('.poster-card');
  state.query = 'Movie 1'; renderInto(root, views.searchOverlay());
  assert.equal(root.querySelector('script'), null);
  assert.ok(!root.contains(card));
  const survivor = root.querySelector('[data-post-id="1"]');
  state.query = 'Movie'; renderInto(root, views.searchOverlay());
  assert.equal(root.querySelector('[data-post-id="1"]'), survivor);
});

test('连续状态更新只修改变化的卡片', () => {
  const { root, state, views } = fixture(); renderInto(root, views.feedView());
  const untouched = root.querySelector('[data-post-id="100"]');
  // If this subtree is traversed for an unrelated state update, fail.
  Object.defineProperty(untouched, 'firstChild', { get() { throw new Error('unchanged card traversed'); } });
  state.favorites.add('0'); renderInto(root, views.feedView());
  assert.equal(root.querySelector('[data-post-id="100"]'), untouched);
});

test('只有进度变化时，跳过列表模板与子树更新', () => {
  const { root, state, views } = fixture(); renderInto(root, views.feedView());
  const grid = root.querySelector('.poster-grid');
  state.progress = '正在抓取'; state.busy = 'refresh';
  const html = views.feedView({ preserveCards: true });
  assert.ok(!html.includes('data-post-id='));
  renderInto(root, html);
  assert.equal(root.querySelector('.poster-grid'), grid);
  assert.equal(grid.querySelectorAll('.poster-card').length, 200);
});

test('刷新进度和完成提示插入、消失后仍保留内容', () => {
  const { root, state, views } = fixture(); renderInto(root, views.feedView());
  const cards = [...root.querySelectorAll('.poster-card')];
  state.busy = 'refresh'; renderInto(root, views.feedView({ preserveCards: true }));
  state.titleNotice = '没有发现新内容'; renderInto(root, views.feedView({ preserveCards: true }));
  state.busy = ''; renderInto(root, views.feedView({ preserveCards: true }));
  state.titleNotice = ''; renderInto(root, views.feedView({ preserveCards: true }));
  assert.equal(root.querySelectorAll('.poster-card').length, cards.length);
  assert.equal(root.querySelector('.poster-card'), cards[0]);
});

test('侧边栏收起和展开时保留内容容器及海报', () => {
  const { root, state, views } = fixture(); renderInto(root, views.feedView());
  const workspace = root.querySelector('.workspace');
  const card = root.querySelector('.poster-card');
  state.sidebarOpen = false; renderInto(root, views.feedView({ preserveCards: true }));
  assert.equal(root.querySelector('.sidebar').getAttribute('aria-hidden'), 'true');
  assert.ok(root.querySelector('.sidebar').hasAttribute('inert'));
  assert.equal(root.querySelector('.workspace'), workspace);
  assert.equal(root.querySelector('.poster-card'), card);
  assert.equal(root.querySelector('#sidebarToggle').getAttribute('aria-expanded'), 'false');
  state.sidebarOpen = true; renderInto(root, views.feedView({ preserveCards: true }));
  assert.ok(root.querySelector('.sidebar'));
  assert.equal(root.querySelector('.workspace'), workspace);
  assert.equal(root.querySelector('.poster-card'), card);
  assert.equal(root.querySelector('#sidebarToggle').getAttribute('aria-expanded'), 'true');
});
