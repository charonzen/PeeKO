import test from 'node:test';
import assert from 'node:assert/strict';
import { parseHTML } from 'linkedom';
import { windowToolbar } from '../src/components/window-toolbar.js';
import { selectFeedPosts } from '../src/services/feed-selection.js';

test('账号下拉选项按订阅顺序展示，并按所选来源的更新时间筛选合并作品', () => {
  const merged = { id:'merged', accountUid:'a', sources:[
    { accountUid:'a', date:'2026-11-29' }, { accountUid:'b', date:'2026-11-20' },
  ] };
  const recent = { id:'recent', accountUid:'b', date:'2026-11-25' };
  const unrelated = { id:'other', accountUid:'a', date:'2026-11-24' };
  const state = {
    accounts:[{ uid:'b', screenName:'账号乙' }, { uid:'a', screenName:'账号甲' }],
    posts:[merged, recent, unrelated],
    feedFilter:'b',
  };
  const { document } = parseHTML(windowToolbar(state, '发现', 3, 'collection'));
  const select = document.querySelector('.window-title #feedAccountSelect');
  const options = [...select.querySelectorAll('option')];
  assert.deepEqual(options.map(option => option.textContent), ['全部', '未读', '账号乙', '账号甲']);
  assert.equal(select.querySelector('option[selected]').value, 'b');
  assert.equal(document.querySelector('.title-filter-trigger .title-line strong').textContent, '账号乙');
  assert.deepEqual(selectFeedPosts(state), [recent, merged]);
  assert.equal(selectFeedPosts(state)[1], merged);
  state.accounts = [{ uid:'a' }];
  assert.equal(selectFeedPosts(state), state.posts);
});

test('未读筛选使用作品成员的未读状态，并在清除后重新计算', () => {
  const merged = { id:'a', memberIds:['a', 'b'] };
  const read = { id:'c' };
  const state = {
    posts:[merged, read],
    feedFilter:'unread',
    workUpdates:new Map([['b', 'updated']]),
  };
  assert.deepEqual(selectFeedPosts(state), [merged]);
  state.workUpdates = new Map();
  assert.deepEqual(selectFeedPosts(state), []);
});
