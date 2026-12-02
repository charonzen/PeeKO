import test from 'node:test';
import assert from 'node:assert/strict';
import { parseHTML } from 'linkedom';
import { createSidebarMotion } from '../src/ui/sidebar-motion.js';

function fixture() {
  const { document, window } = parseHTML('<div id="app"><div class="desktop-shell"><aside id="appSidebar"></aside><button id="sidebarToggle"></button><main id="workspace"><section class="poster-grid"><article class="poster-card" data-post-id="one"><img src="poster.jpg"></article></section></main></div></div>');
  const root = document.querySelector('#app');
  const state = { sidebarOpen: true };
  const workspace = root.querySelector('#workspace');
  const card = root.querySelector('article');
  const rect = (left, width) => ({ left, right:left + width, width, top:0, bottom:600, height:600 });
  let layouts = 0;
  const animations = [];
  workspace.getBoundingClientRect = () => rect(0, 1000);
  for (const [selector, open, closed] of [
    ['#appSidebar', rect(0, 220), rect(-220, 220)],
    ['#sidebarToggle', rect(176, 32), rect(118, 32)],
    ['article', rect(232, 200), rect(12, 220)],
  ]) {
    const element = root.querySelector(selector);
    element.getBoundingClientRect = () => state.sidebarOpen ? open : closed;
    element.animate = recordAnimation(element);
  }
  function recordAnimation(element) {
    return frames => {
      const entry = { element, frames, cancelled:false };
      animations.push(entry);
      return { finished:new Promise(() => {}), cancel() { entry.cancelled = true; } };
    };
  }
  const shell = root.querySelector('.desktop-shell');
  shell.animate = recordAnimation(shell);
  Object.defineProperty(root.querySelector('#appSidebar'), 'offsetWidth', { value:220 });
  const resizeTarget = new window.EventTarget();
  const reducedMotion = new window.EventTarget();
  reducedMotion.matches = false;
  const controller = createSidebarMotion(root, {
    state, resizeTarget, reducedMotion, readStyle:() => undefined,
    onLayout() { layouts++; },
  });
  return { root, state, card, controller, animations, resizeTarget, reducedMotion, window, layouts:() => layouts };
}

test('侧栏、按钮和海报一起过渡，海报保留原有图片节点', () => {
  const { root, state, card, controller, animations, layouts } = fixture();
  const image = card.querySelector('img');
  controller.toggle();
  assert.equal(state.sidebarOpen, false);
  assert.equal(root.querySelector('#sidebarToggle').getAttribute('aria-expanded'), 'false');
  assert.ok(root.querySelector('#appSidebar').hasAttribute('inert'));
  assert.equal(layouts(), 1);
  assert.equal(root.querySelector('img'), image);
  assert.equal(animations.length, 3);
  assert.deepEqual(animations[0].frames, [
    { '--sidebar-edge':'220px' }, { '--sidebar-edge':'0px' }
  ]);
  assert.equal(animations.find(entry => entry.element === card).frames[0].translate, '220px 0px');
  assert.equal(animations.find(entry => entry.element === card).frames[0].scale, 200 / 220);
  controller.destroy();
});

test('连续切换替换旧动画，窗口缩放结束当前过渡', () => {
  const { root, state, controller, animations, resizeTarget, window, layouts } = fixture();
  controller.toggle();
  root.querySelector('#appSidebar').getBoundingClientRect = () => ({ right:84 });
  controller.toggle();
  assert.equal(state.sidebarOpen, true);
  assert.equal(layouts(), 2);
  assert.ok(animations.slice(0, 3).every(entry => entry.cancelled));
  assert.ok(animations.slice(3).every(entry => !entry.cancelled));
  assert.deepEqual(animations[3].frames, [
    { '--sidebar-edge':'84px' }, { '--sidebar-edge':'220px' }
  ]);
  resizeTarget.dispatchEvent(new window.Event('resize'));
  assert.ok(animations.every(entry => entry.cancelled));
  controller.destroy();
});

test('减少动态效果时直接应用新布局', () => {
  const { controller, animations, reducedMotion, layouts } = fixture();
  reducedMotion.matches = true;
  controller.toggle();
  assert.equal(layouts(), 1);
  assert.equal(animations.length, 0);
  controller.destroy();
});
