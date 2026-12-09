import test from 'node:test';
import assert from 'node:assert/strict';
import { postCard } from '../src/components/post-card.js';
import { clearWorkUpdate, collectWorkUpdates, countUnreadWorks, loadWorkUpdates, saveWorkUpdates, workNotice } from '../src/services/work-updates.js';
import { createFeedController } from '../src/services/feed-controller.js';
import { createWeiboEngine } from '../shared/weibo-engine.js';

test('未读标记跟随合并成员，打开作品后清除封面提示', () => {
  const previous = { id:'b', title:'故事', downloadLinks:['https://pan.quark.cn/s/b'] };
  const merged = { ...previous, id:'a', memberIds:['a','b'] };
  const brandNew = { id:'c', title:'新作品' };
  const updates = collectWorkUpdates([previous], [merged, brandNew], new Map());
  assert.equal(workNotice(merged, updates), 'updated');
  assert.equal(workNotice(brandNew, updates), 'new');
  assert.match(postCard(merged, { favorites:new Set(), workUpdates:updates }), /class="work-update-badge">有更新<\/span><h2>/);
  assert.match(postCard(brandNew, { favorites:new Set(), workUpdates:updates }), /class="work-update-badge">新收录<\/span><h2>/);
  assert.deepEqual(collectWorkUpdates([merged, brandNew], [merged, brandNew], updates), updates);
  assert.doesNotMatch(postCard(merged, { favorites:new Set(), workUpdates:clearWorkUpdate(merged, updates) }), /class="work-update-badge"/);
  assert.equal(workNotice(brandNew, clearWorkUpdate(brandNew, updates)), undefined);
  const expandedNew = { ...brandNew, memberIds:['c', 'd'] };
  assert.equal(workNotice(expandedNew, collectWorkUpdates([brandNew], [expandedNew], updates)), 'new');
  let value;
  const storage = { getItem:() => value, setItem:(_key, data) => { value = data; } };
  saveWorkUpdates(storage, updates);
  assert.deepEqual(loadWorkUpdates(storage), updates);
  value = JSON.stringify(['b']);
  assert.deepEqual(loadWorkUpdates(storage), new Map([['b', 'updated']]));
});

test('链接增加会触发更新提示，链接重排不会触发', () => {
  const before = { id:'a', downloadLinks:['one', 'two'] };
  const reordered = { ...before, downloadLinks:['two', 'one'] };
  const updated = { ...before, downloadLinks:['one', 'two', 'three'] };
  assert.equal(collectWorkUpdates([before], [reordered], new Map()).size, 0);
  assert.equal(workNotice(updated, collectWorkUpdates([before], [updated], new Map())), 'updated');
});

test('订阅和刷新快照标记新作品，启动恢复和更改时间范围不补标', () => {
  const account = uid => ({ uid });
  const post = (id, accountUid) => ({
    id, accountUid, createdAt:new Date().toISOString(),
    textHtml:{ alpha:'第一部电影', beta:'第二部电影', gamma:'第三部电影', delta:'第四部电影' }[id],
    downloadLinks:[`https://pan.quark.cn/s/${id}`]
  });
  const original = post('alpha', '1');
  const subscribed = post('beta', '2');
  const engine = createWeiboEngine({ chrome:{}, fetch() {} });
  const state = { posts:[], workUpdates:new Map(), loading:true, busy:'' };
  const feed = createFeedController({
    state, getWatcher:() => ({ engine }), render() {}, saveUpdates:updates => { state.workUpdates = updates; }
  });
  feed.applyState({ accounts:[account('1')], posts:[original] });
  assert.equal(state.workUpdates.size, 0);
  state.loading = false;
  state.busy = 'add';
  const snapshot = { accounts:[account('1'), account('2')], posts:[original, subscribed] };
  feed.applyState(snapshot);
  assert.equal(state.workUpdates.get(subscribed.id), 'new');
  assert.equal(state.workUpdates.has(original.id), false);
  state.busy = 'range';
  const expanded = { ...snapshot, posts:[...snapshot.posts, post('gamma', '2')] };
  feed.applyState(expanded);
  assert.equal(state.workUpdates.has('gamma'), false);
  state.busy = 'refresh';
  feed.applyState({ ...expanded, posts:[...expanded.posts, post('delta', '2')] });
  assert.equal(state.workUpdates.get('delta'), 'new');
});

test('菜单栏按未读作品计数，合并来源只计一次', () => {
  const updated = { id:'a', memberIds:['a', 'b'] };
  const added = { id:'c' };
  const posts = [updated, added, { id:'d' }];
  const unread = new Map([['a', 'updated'], ['b', 'updated'], ['c', 'new'], ['removed', 'new']]);

  assert.equal(countUnreadWorks(posts, unread), 2);
  const afterRead = clearWorkUpdate(updated, unread);
  assert.equal(countUnreadWorks(posts, afterRead), 1);
  assert.equal(countUnreadWorks(posts, clearWorkUpdate(added, afterRead)), 0);
});

test('收藏任务保持并发保护，成功时无需整页渲染', async () => {
  const state = { busy:'', titleNotice:'原有提示' };
  let renders = 0;
  const feed = createFeedController({ state, render:() => { renders++; } });
  await feed.task('favorite', async () => {
    assert.equal(state.busy, 'favorite');
    await feed.task('favorite', () => assert.fail('同一时刻只保存一次收藏'));
    assert.equal(state.titleNotice, '原有提示');
  });
  assert.equal(state.busy, '');
  assert.equal(renders, 0);
});
