import test from 'node:test';
import assert from 'node:assert/strict';
import { formatCollectionProgress } from '../src/services/collection-progress.js';

test('采集提示展示真实页数和当前页完成数，不伪造整体百分比', () => {
  assert.equal(formatCollectionProgress({ stage:'resolving' }), '正在识别微博账号');
  assert.equal(formatCollectionProgress({ stage:'fetching', page:3, completed:40 }), '正在读取第 3 页微博 · 已处理 40 条');
  assert.equal(formatCollectionProgress({ stage:'enriching', page:3, completed:4, total:20 }), '正在检查第 3 页下载链接 · 4/20 条');
  assert.equal(formatCollectionProgress({ stage:'saving', completed:60 }), '正在保存账号和 60 条微博');
});
