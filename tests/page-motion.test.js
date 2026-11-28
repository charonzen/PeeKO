import test from 'node:test';
import assert from 'node:assert/strict';
import { parseHTML } from 'linkedom';
import { createPageMotion } from '../src/ui/page-motion.js';

function fixture() {
  const { document, window } = parseHTML('<html><body><main id="workspace"><section class="poster-grid"><article class="poster-card"></article><article class="poster-card"></article><article class="poster-card"></article></section></main></body></html>');
  const root = document.body;
  const rect = { top: 0, bottom: 600, left: 0, right: 800 };
  root.querySelector('#workspace').getBoundingClientRect = () => rect;
  const calls = [];
  root.querySelectorAll('.poster-card').forEach((element, index) => {
    element.getBoundingClientRect = () => index === 2 ? { ...rect, top: 700, bottom: 900 } : rect;
    element.animate = (frames, timing) => {
      const animation = { frames, timing, cancelled: false, finished: new Promise(() => {}), cancel() { this.cancelled = true; } };
      calls.push(animation);
      return animation;
    };
  });
  const reducedMotion = new window.EventTarget();
  reducedMotion.matches = false;
  const motion = createPageMotion(root, { reducedMotion, readStyle: () => ({ getPropertyValue: () => '' }) });
  return { root, calls, motion, reducedMotion, window };
}

test('页面切换只交错播放可见卡片，普通状态更新不重播，快速切换取消旧动画', () => {
  const { motion, calls } = fixture();
  motion.update('feed', { loading: true });
  assert.equal(calls.length, 0);
  motion.update('feed');
  assert.deepEqual(calls.map(call => call.timing.delay), [0, 28]);
  assert.equal(calls[0].timing.duration, 500);
  motion.update('feed');
  assert.equal(calls.length, 2);
  motion.update('starred');
  assert.ok(calls.slice(0, 2).every(call => call.cancelled));
  assert.equal(calls.length, 4);
  motion.destroy();
  assert.ok(calls.every(call => call.cancelled));
});

test('减少动态效果与用户交互立即终止入场', () => {
  const { motion, calls, reducedMotion, root, window } = fixture();
  motion.update('feed');
  root.dispatchEvent(new window.Event('pointerdown'));
  assert.ok(calls.every(call => call.cancelled));
  reducedMotion.matches = true;
  motion.update('starred');
  assert.equal(calls.length, 2);
  motion.destroy();
});

test('设置区块使用 BooMO 的 60ms 间隔和无缩放入场', () => {
  const { root, motion, calls } = fixture();
  root.querySelector('.poster-grid').className = 'settings-content';
  motion.update('settings');
  assert.deepEqual(calls.map(call => call.timing.delay), [0, 60]);
  assert.equal(calls[0].frames[0].scale, '1');
  motion.destroy();
});

test('侧边栏重排可显式重播当前页面入场，普通更新仍不重播', () => {
  const { motion, calls } = fixture();
  motion.update('feed');
  motion.update('feed', { force: true });
  assert.equal(calls.length, 4);
  assert.ok(calls.slice(0, 2).every(call => call.cancelled));
  motion.update('feed');
  assert.equal(calls.length, 4);
  motion.destroy();
});
