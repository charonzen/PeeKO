import test from 'node:test';
import assert from 'node:assert/strict';
import { parseHTML } from 'linkedom';
import { resourceTimeline } from '../src/components/resource-timeline.js';

test('合并作品按原微博时间列出资源，每个节点只显示该微博的链接', () => {
  const older = 'https://pan.baidu.com/s/older';
  const newer = 'https://pan.quark.cn/s/newer';
  const { document } = parseHTML(resourceTimeline({ sources:[
    { author:'较早来源', date:'2026-11-17T08:00:00Z', downloadLinks:[older] },
    { author:'较新来源', date:'2026-11-19T08:00:00Z', downloadLinks:[newer, newer] },
  ] }, { hasUpdate:true }));
  const entries = [...document.querySelectorAll('.resource-timeline-entry')];
  assert.deepEqual(entries.map(entry => entry.querySelector('strong').textContent), ['较新来源', '较早来源']);
  assert.deepEqual(entries.map(entry => [...entry.querySelectorAll('button')].map(button => button.dataset.downloadUrl)), [[newer], [older]]);
  assert.equal(entries[0].querySelector('.resource-timeline-dot.has-update')?.getAttribute('aria-label'), '有更新');
  assert.equal(entries[1].querySelector('.resource-timeline-dot')?.getAttribute('aria-hidden'), 'true');
});
