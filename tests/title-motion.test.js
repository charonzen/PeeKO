import test from 'node:test';
import assert from 'node:assert/strict';
import { parseHTML } from 'linkedom';
import { createTitleMotion } from '../src/ui/title-motion.js';
import { createViews } from '../src/components/views.js';
import { renderInto } from '../src/ui/reconcile.js';

test('刷新文案滚动替换，同一进度不重播，结束恢复标题和数字，不出现刷新 toast', async () => {
  const { document, window } = parseHTML('<div id="app"></div>');
  const root = document.querySelector('#app');
  const calls = [];
  window.HTMLElement.prototype.animate = function(frames, timing) { let resolve; const finished = new Promise(done => resolve = done); calls.push({ frames, timing, resolve }); return { cancel() {}, finished }; };
  const state = { route:'feed', sidebarOpen:true, query:'', posts:[], accounts:[], favorites:new Set(), refreshing:false };
  const views = createViews(state);
  const motion = createTitleMotion(root, { reducedMotion:() => false });
  const render = () => { renderInto(root, views.feedView()); motion.update(); };
  render();
  root.querySelector('.title-viewport').getBoundingClientRect = function() { return { width: this.textContent === '发现0' ? 60 : 180 }; };
  state.refreshing = true; state.busy = 'refresh'; state.progress = '正在抓取测试账号…'; render();
  assert.equal(root.querySelector('#progressStatus'), null);
  assert.equal(root.querySelector('.title-line strong').textContent, state.progress);
  assert.equal(calls.length, 3); render(); assert.equal(calls.length, 3);
  assert.deepEqual(calls[2].frames, [{ width: "60px" }, { width: "180px" }]);
  assert.equal(root.querySelectorAll('.title-line-previous').length, 1);
  assert.equal(calls[0].timing.duration, 320);
  calls.forEach(call => call.resolve()); await new Promise(resolve => setImmediate(resolve));
  state.titleNotice = '没有发现新内容。'; state.refreshing = false; state.busy = ''; render();
  assert.equal(root.querySelector('.title-line strong').textContent, state.titleNotice);
  state.titleNotice = ''; render();
  assert.equal(root.querySelector('.title-line strong').textContent, '没有发现新内容。');
  calls.forEach(call => call.resolve()); await new Promise(resolve => setImmediate(resolve));
  assert.equal(root.querySelector('.title-line strong').textContent, '发现');
  assert.equal(root.querySelector('.title-count').textContent, '0');
  const beforeRouteChange = calls.length;
  state.route = 'subscriptions';
  renderInto(root, views.simpleView('subscriptions')); motion.update();
  assert.equal(root.querySelector('.title-line strong').textContent, '订阅');
  assert.equal(calls.length, beforeRouteChange);
  renderInto(root, views.feedView()); motion.update();
  assert.equal(root.querySelector('.title-line strong').textContent, '发现');
  assert.equal(calls.length, beforeRouteChange);
  motion.destroy();
  assert.equal(root.querySelector('.title-line-previous'), null);
});

test('切换发现筛选时，胶囊宽度按目标昵称和数量过渡', () => {
  const { document, window } = parseHTML('<div id="app"></div>');
  const root = document.querySelector('#app');
  const calls = [];
  window.HTMLElement.prototype.animate = function(frames) {
    calls.push({ element:this, frames });
    return { cancel() {}, finished:new Promise(() => {}) };
  };
  const post = { id:'a', title:'示例', accountUid:'12345' };
  const state = { route:'feed', sidebarOpen:true, query:'', posts:[post], favorites:new Set(),
    accounts:[{ uid:'12345', screenName:'很长的订阅账号名称' }] };
  const views = createViews(state);
  const motion = createTitleMotion(root, { reducedMotion:() => false });
  const render = () => { renderInto(root, views.feedView()); motion.update(); };
  render();
  const capsule = root.querySelector('.window-title');
  capsule.getBoundingClientRect = () => ({ width:capsule.querySelector('strong').textContent === '发现' ? 80 : 182 });
  state.feedFilter = '12345';
  render();
  assert.deepEqual(calls.find(call => call.element === capsule).frames, [{ width:'80px' }, { width:'182px' }]);
  motion.destroy();
});

test('发现页标题正在滚动时切到收藏，移除发现页选择器并恢复正确标题', () => {
  const { document, window } = parseHTML('<div id="app"></div>');
  const root = document.querySelector('#app');
  window.HTMLElement.prototype.animate = () => ({ cancel() {}, finished:new Promise(() => {}) });
  const state = { route:'feed', sidebarOpen:true, query:'', posts:[], favorites:new Set(),
    accounts:[{ uid:'12345', screenName:'测试账号' }] };
  const views = createViews(state);
  const motion = createTitleMotion(root, { reducedMotion:() => false });
  const show = route => {
    state.route = route;
    renderInto(root, route === 'feed' ? views.feedView() : views.simpleView(route));
    motion.update();
  };
  show('feed');
  state.feedFilter = '12345';
  show('feed');
  assert.ok(root.querySelector('.title-line-previous'));
  show('starred');
  assert.equal(root.querySelector('.window-title strong').textContent, '收藏');
  assert.equal(root.querySelector('.window-title .title-count').textContent, '0');
  assert.equal(root.querySelector('.window-title .settings-select-shell'), null);
  assert.equal(root.querySelector('.window-title .title-line-previous'), null);
  show('feed');
  assert.equal(root.querySelector('.title-filter-trigger strong').textContent, '测试账号');
  assert.equal(root.querySelectorAll('.title-viewport').length, 1);
  motion.destroy();
});
