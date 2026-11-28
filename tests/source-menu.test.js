import test from 'node:test';
import assert from 'node:assert/strict';
import { parseHTML } from 'linkedom';
import { createSourceMenu, sourceControl, sourceEntries } from '../src/components/source-menu.js';
import { postCard } from '../src/components/post-card.js';
import { renderInto } from '../src/ui/reconcile.js';

const post = {
  id:'post', title:'律界战争', poster:'poster.jpg',
  sources:[
    { originalUrl:'https://m.weibo.cn/detail/2', author:'新来源', title:'律界战争 第一季（2026）全8集 1080p' },
    { originalUrl:'https://m.weibo.cn/detail/1', author:'旧来源', title:'律界战争', textHtml:'发布账号超话<br>律界战争 第一季<br>第０１－０７集<br>剧情简介' },
    { originalUrl:'https://m.weibo.cn/detail/1', author:'重复来源' },
    { originalUrl:'https://m.weibo.cn/detail/0', author:'无集数来源', title:'律界战争 第一季', textHtml:'剧中角色在第2集中再次见面' }
  ]
};
const state = { favorites:new Set() };

test('封面和详情共享微博来源菜单，保持来源顺序，选择后只打开对应微博', () => {
  const { document, window } = parseHTML(`<html><body><div id="app">
    ${postCard(post, state)}
    ${sourceControl(sourceEntries(post), 'detail-source')}
    <button id="outside"></button>
  </div></body></html>`);
  const root = document.querySelector('#app');
  const opened = [];
  const sourceMenu = createSourceMenu({ root, openUrl:url => opened.push(url) });
  const click = element => element.dispatchEvent(new window.Event('click', { bubbles:true }));
  const cover = root.querySelector('.open-post');
  const detail = root.querySelector('.detail-source');
  try {
    click(cover);
    const menu = document.querySelector('#postSourceMenu');
    assert.deepEqual([...menu.querySelectorAll('button')].map(button => button.textContent), ['新来源 全8集', '旧来源 第01-07集', '无集数来源']);
    assert.equal(cover.getAttribute('aria-expanded'), 'true');
    assert.equal(cover.hasAttribute('data-tooltip-suppressed'), true);
    assert.deepEqual(opened, []);

    click(detail);
    assert.equal(document.querySelector('#postSourceMenu'), menu);
    assert.equal(cover.getAttribute('aria-expanded'), 'false');
    assert.equal(cover.hasAttribute('data-tooltip-suppressed'), false);
    assert.equal(detail.getAttribute('aria-expanded'), 'true');
    click(menu.querySelectorAll('.post-source-episode')[1]);
    assert.equal(detail.getAttribute('aria-expanded'), 'false');
    assert.equal(document.querySelector('#postSourceMenu'), null);
    assert.deepEqual(opened, [post.sources[1].originalUrl]);

    click(cover);
    const escape = new window.Event('keydown', { bubbles:true, cancelable:true });
    escape.key = 'Escape';
    menu.firstElementChild.dispatchEvent(escape);
    assert.equal(escape.defaultPrevented, true);
    assert.equal(document.querySelector('#postSourceMenu'), null);

    click(cover);
    click(root.querySelector('#outside'));
    assert.equal(document.querySelector('#postSourceMenu'), null);
  } finally {
    sourceMenu.destroy();
  }
});

test('来源更新时重新渲染封面，单来源按钮直接关联原微博', () => {
  const { document } = parseHTML('<div id="app"></div>');
  const root = document.querySelector('#app');
  const single = { ...post, sources:post.sources.slice(0, 1) };
  renderInto(root, postCard(single, state));
  assert.equal(root.querySelector('.open-post').dataset.downloadUrl, post.sources[0].originalUrl);
  renderInto(root, postCard(post, state));
  const button = root.querySelector('.open-post');
  assert.equal(button.hasAttribute('data-download-url'), false);
  assert.equal(JSON.parse(button.getAttribute('data-source-entries')).length, 3);
});
