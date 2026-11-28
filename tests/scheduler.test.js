import test from 'node:test';
import assert from 'node:assert/strict';
import { frameLatest } from '../src/ui/frame-latest.js';
test('输入合并到下一帧，关闭后取消待处理渲染', () => {
  let pending, requests = 0; const values = [];
  const schedule = frameLatest(value => values.push(value), { request(fn) { pending = fn; return ++requests; }, cancel() { pending = undefined; } });
  schedule('a'); schedule('ab'); schedule('abc'); assert.equal(requests, 1);
  pending(); assert.deepEqual(values, ['abc']);
  schedule('closed'); schedule.cancel(); assert.equal(pending, undefined);
});
