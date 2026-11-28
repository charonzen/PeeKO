import test from 'node:test';
import assert from 'node:assert/strict';
import { parseHTML } from 'linkedom';
import { createSidebarMotion } from '../src/ui/sidebar-motion.js';

function fixture() {
  const { document, window } = parseHTML('<div id="app"><div class="desktop-shell"><aside id="appSidebar"></aside><main id="workspace"><button id="sidebarToggle"></button><section class="poster-grid"><article><img src="poster.jpg"></article></section></main></div></div>');
  const root = document.querySelector('#app');
  const workspace = root.querySelector('#workspace');
  root.querySelector('article').getBoundingClientRect = () => { throw new Error('card measured by toggle'); };
  let id = 0, layouts = 0, reveals = 0, finished = 0;
  const frames = new Map();
  const resizeTarget = new window.EventTarget();
  const reducedMotion = new window.EventTarget();
  reducedMotion.matches = false;
  root.querySelector('#appSidebar').getAnimations = () => [{ finish() { finished++; } }];
  const state = { sidebarOpen: true };
  const controller = createSidebarMotion(root, {
    state, resizeTarget, reducedMotion,
    requestFrame(callback) { frames.set(++id, callback); return id; },
    cancelFrame(id) { frames.delete(id); },
    onLayout() { layouts++; }, onReveal() { reveals++; }
  });
  const tick = () => { const pending = [...frames.values()]; frames.clear(); pending.forEach(callback => callback()); };
  return { root, workspace, state, controller, frames, tick, resizeTarget, reducedMotion, window, counts: () => ({ layouts, reveals, finished }) };
}

test('点击立即切换侧栏、隐藏内容，布局完成后的下一帧才重新显示', () => {
  const { root, workspace, state, controller, tick, counts } = fixture();
  const image = root.querySelector('img');
  controller.toggle();
  assert.equal(state.sidebarOpen, false);
  assert.equal(root.querySelector('#sidebarToggle').getAttribute('aria-expanded'), 'false');
  assert.ok(root.querySelector('#appSidebar').hasAttribute('inert'));
  assert.ok(workspace.classList.contains('is-reflowing'));
  assert.deepEqual(counts(), { layouts: 0, reveals: 0, finished: 0 });
  tick();
  assert.equal(counts().layouts, 1);
  assert.ok(workspace.classList.contains('is-reflowing'));
  tick();
  assert.equal(counts().reveals, 1);
  assert.equal(workspace.classList.contains('is-reflowing'), false);
  assert.equal(root.querySelector('img'), image);
  controller.destroy();
});

test('快速连点只完成最新一次重排，取消和销毁都恢复可见内容', () => {
  const { workspace, state, controller, tick, frames, counts } = fixture();
  controller.toggle(); tick();
  controller.toggle();
  assert.equal(state.sidebarOpen, true);
  assert.equal(frames.size, 1);
  tick(); tick();
  assert.equal(counts().reveals, 1);
  assert.equal(workspace.classList.contains('is-reflowing'), false);
  controller.toggle(); controller.cancel(); tick();
  assert.equal(frames.size, 0);
  assert.equal(workspace.classList.contains('is-reflowing'), false);
  controller.toggle(); controller.destroy(); tick();
  assert.equal(workspace.classList.contains('is-reflowing'), false);
});

test('窗口缩放打断待处理动画；减少动态效果时同步完成布局和显示', () => {
  const { workspace, controller, tick, frames, resizeTarget, reducedMotion, window, counts } = fixture();
  controller.toggle();
  resizeTarget.dispatchEvent(new window.Event('resize'));
  tick();
  assert.equal(frames.size, 0);
  assert.equal(workspace.classList.contains('is-reflowing'), false);
  assert.equal(counts().finished, 1);
  reducedMotion.matches = true;
  controller.toggle();
  assert.equal(frames.size, 0);
  assert.equal(workspace.classList.contains('is-reflowing'), false);
  assert.equal(counts().layouts, 2);
  controller.destroy();
});
