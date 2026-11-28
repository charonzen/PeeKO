import test from 'node:test';
import assert from 'node:assert/strict';
import { parseHTML } from 'linkedom';
import { createAccountAvatar } from '../src/ui/account-avatar.js';

function fixture() {
  const { document } = parseHTML('<div id="dialog"><div class="account-avatar-flip"><div class="account-avatar-back"><img /></div></div></div>');
  let node = document.querySelector('#dialog'), resolveSource;
  const image = node.querySelector('img'), flip = node.querySelector('.account-avatar-flip');
  const animations = [];
  flip.animate = (frames, options) => {
    let finish;
    const result = { frames, options, finished:new Promise(resolve => { finish = resolve; }), cancel() {}, finish };
    animations.push(result); return result;
  };
  const avatar = createAccountAvatar({ element:() => node, resolveSource:() => new Promise(resolve => { resolveSource = resolve; }), reducedMotion:() => false });
  return { avatar, image, flip, animations, resolve(value) { resolveSource(value); }, remove() { node = null; } };
}

test('头像加载成功后才播放 BooMO 半圈回弹，最终停在用户头像', async () => {
  const f = fixture(), pending = f.avatar.show('https://example.test/avatar');
  f.resolve('asset:avatar'); await Promise.resolve();
  assert.equal(f.animations.length, 0);
  f.image.onload(); await Promise.resolve();
  assert.equal(f.animations.length, 1);
  assert.equal(f.animations[0].options.duration, 1050);
  assert.equal(f.animations[0].frames.at(-1).transform, 'rotateY(-180deg)');
  f.animations[0].finish(); await pending;
  assert.equal(f.flip.style.transform, 'rotateY(-180deg)');
  assert.equal(f.flip.classList.contains('is-flipping'), false);
});

test('切页后迟到的头像不更新旧弹窗，加载失败保留默认头像', async () => {
  const f = fixture(), pending = f.avatar.show('avatar');
  f.avatar.reset(); f.remove(); f.resolve('asset:stale'); await pending;
  assert.equal(f.image.getAttribute('src'), null);
  assert.equal(f.animations.length, 0);
  const g = fixture(), failed = g.avatar.show('broken');
  g.resolve('asset:broken'); await Promise.resolve(); g.image.onerror(); await failed;
  assert.equal(g.animations.length, 0);
});

test('一次识别只翻一次，后续不同尺寸或签名的头像不再触发翻面', async () => {
  const f = fixture(), first = f.avatar.show('profile-avatar');
  await f.avatar.show('post-avatar');
  f.resolve('asset:first'); await Promise.resolve(); f.image.onload(); await Promise.resolve();
  assert.equal(f.animations.length, 1);
  f.animations[0].finish(); await first;
  await f.avatar.show('another-avatar?signature=changed');
  assert.equal(f.animations.length, 1);
  assert.equal(f.image.src, 'asset:first');
});
