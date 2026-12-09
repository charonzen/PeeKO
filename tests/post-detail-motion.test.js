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

test('翻转使用遮罩坐标，但落点和尺寸与实际详情一致，退出沿同一路径反向播放', async () => {
  const { document, window } = parseHTML(`<html><body>
    <article><div class="poster-media"></div></article>
    <div class="panel-overlay"><div class="ui-mask-layer"></div><div class="post-detail"></div></div>
  </body></html>`);
  const source = document.querySelector('article');
  const media = source.firstElementChild;
  const overlay = document.querySelector('.panel-overlay');
  const detail = overlay.querySelector('.post-detail');
  const animationCalls = [];
  window.innerWidth = 1280;
  window.innerHeight = 800;
  window.getComputedStyle = () => ({ borderRadius:'12px', getPropertyValue:() => '' });
  window.HTMLElement.prototype.animate = function (frames, options) {
    animationCalls.push({ element:this, frames, options });
    return { finished:Promise.resolve(), cancel() {} };
  };
  const rect = (left, top, width, height) => ({ left, top, width, height, right:left + width, bottom:top + height });
  source.getBoundingClientRect = media.getBoundingClientRect = () => rect(140, 80, 200, 300);
  overlay.getBoundingClientRect = () => rect(100, 20, 1180, 780);
  detail.getBoundingClientRect = () => {
    assert.ok(overlay.classList.contains('is-detail-flying'));
    return rect(360, 120, 600, 560);
  };

  const motion = createPostDetailMotion(overlay, source);
  const travel = () => animationCalls.filter(call => call.element.className === 'post-detail-flight');
  const start = travel()[0];
  assert.equal(start.element.style.left, '140px');
  assert.equal(start.element.style.top, '210px');
  assert.equal(start.frames.at(-1).transform, 'translate(420px, 170px)');
  const shape = animationCalls.find(call => call.element.className === 'post-detail-flight-frame');
  assert.equal(shape.frames[1].offset, .5);
  assert.equal(parseFloat(shape.frames[1].width) * 1.5, parseFloat(shape.frames[1].height));
  assert.equal(shape.frames.at(-1).height, '560px');

  await motion.ready;
  assert.equal(overlay.querySelector('.post-detail-flight'), null);
  assert.equal(await motion.exit(), true);
  assert.deepEqual(travel()[1].frames, start.frames);
  assert.equal(travel()[1].options.direction, 'reverse');
  assert.equal(overlay.querySelector('.post-detail-flight'), null);
});
