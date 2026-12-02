import test from 'node:test';
import assert from 'node:assert/strict';
import { mergeWorks } from '../src/services/works.js';
import { summarizeRefresh, refreshSummaryText } from '../src/services/refresh-summary.js';
const post = (id, title, link = id) => ({ id, title, date:'2026-11-16', downloadLinks:[`https://pan.quark.cn/s/${link}`] });

test('多条新微博合并为一部新作品，已有作品补充来源只计一次更新', () => {
  const before = mergeWorks([post('1', '故事 全12集')]);
  const after = mergeWorks([post('1', '故事 全12集'), post('2', '故事', '1'), post('3', '故事', 'new'), post('4', '新片'), post('5', '新片')]);
  assert.deepEqual(summarizeRefresh(before, after), { added:1, updated:1, removed:0 });
  assert.equal(refreshSummaryText(summarizeRefresh(before, after)), '新增 1 部作品，更新 1 部已有作品。');
});

test('成员顺序与代表 ID 改变不重复计数；资源链接补充计为更新', () => {
  const before = [{ ...post('b', '故事'), memberIds:['a','b'] }];
  const reordered = [{ ...before[0], id:'a', memberIds:['b','a'] }];
  assert.deepEqual(summarizeRefresh(before, reordered), { added:0, updated:0, removed:0 });
  reordered[0].downloadLinks.push('https://pan.quark.cn/s/extra');
  // Use an independent baseline so this models immutable app snapshots.
  assert.equal(summarizeRefresh([{ ...before[0], downloadLinks:['https://pan.quark.cn/s/b'] }], reordered).updated, 1);
});

test('移出列表与新增分别统计，重复刷新无更新', () => {
  const before = [post('1','旧片'), post('2','保留')], after = [post('2','保留'), post('3','新片')];
  assert.deepEqual(summarizeRefresh(before, after), { added:1, updated:0, removed:1 });
  assert.equal(refreshSummaryText(summarizeRefresh(after, after)), '没有发现新内容。');
});

test('补入完整片名时，代表标题切换仍只计一次已有作品更新', () => {
  const first = post('1', '独家黑幕 第二季');
  const before = mergeWorks([first]);
  const after = mergeWorks([first, post('2', '独家黑幕 第2季 The Secret Season 2（2026）全8集')]);
  assert.deepEqual(summarizeRefresh(before, after), { added:0, updated:1, removed:0 });
});

test('刷新提示区分本次新增、累计未读和刷新失败数', () => {
  const summary = { added:1, updated:0, removed:0 };
  assert.equal(refreshSummaryText(summary, { unread:7 }), '本次新增 1 部作品，当前未读 7 部。');
  assert.equal(refreshSummaryText(summary, { unread:1 }), '本次新增 1 部作品。');
  assert.equal(refreshSummaryText(summary, { unread:7, failed:1 }), '本次新增 1 部作品，1 个账号刷新失败，当前未读 7 部。');
});
