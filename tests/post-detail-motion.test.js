import test from 'node:test';
import assert from 'node:assert/strict';
import { parseHTML } from 'linkedom';
import { createPostDetailMotion } from '../src/ui/post-detail-motion.js';

test('详情移除后原卡片先保持原尺寸，再缩小并恢复', () => {
  const { document, window } = parseHTML('<html><body><article></article><div id="overlay"></div></body></html>');
  window.innerWidth = 1200;
  window.innerHeight = 800;
  const card = document.querySelector('article');
  const overlay = document.querySelector('#overlay');
  card.getBoundingClientRect = () => ({ left:10, right:210, top:10, bottom:310, width:200, height:300 });
  const animations = [];
  card.animate = frames => animations.push(frames);
  const motion = createPostDetailMotion(overlay, card);
  motion.rebound();
  assert.equal(animations.length, 0);
  overlay.remove();
  motion.rebound();
  assert.deepEqual(animations[0].map(frame => frame.transform), [
    'scale(1)', 'scale(1)', 'scale(0.98)', 'scale(1)',
  ]);
});
