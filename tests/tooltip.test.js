import test from 'node:test';
import assert from 'node:assert/strict';
import { parseHTML } from 'linkedom';
import { createTooltip } from '../src/ui/tooltip.js';
import { lastRefreshLabel } from '../src/components/update-time.js';

test('tooltip 单实例、延迟展示、安全文案、边缘定位及销毁', () => {
  const { document, window } = parseHTML('<html><body><button data-tooltip="搜索" aria-label="搜索"></button></body></html>');
  const timers = new Map(); let sequence = 0;
  const options = { document, window, getComputedStyle: () => ({ visibility: 'visible', getPropertyValue: key => ({ '--anchored-gap': '8', '--anchored-inset-inline': '16', '--anchored-inset-block': '8' })[key] }), requestAnimationFrame: () => 1, cancelAnimationFrame() {}, setTimeout(fn, delay) { timers.set(++sequence, { fn, delay }); return sequence; }, clearTimeout(id) { timers.delete(id); } };
  window.innerWidth = 720; window.innerHeight = 620;
  const api = createTooltip(options); assert.equal(createTooltip(options), api);
  const button = document.querySelector('button'), tooltip = document.querySelector('[role="tooltip"]');
  button.getClientRects = () => [{}];
  button.getBoundingClientRect = () => ({ left: 680, top: 12, right: 708, bottom: 40, width: 28 });
  Object.defineProperties(tooltip, { offsetWidth: { value: 80 }, offsetHeight: { value: 28 } });
  button.dataset.tooltip = '<script>搜索</script>';
  button.dispatchEvent(new window.Event('pointerover', { bubbles: true }));
  assert.equal(tooltip.getAttribute('aria-hidden'), 'true');
  assert.equal([...timers.values()][0].delay, 360);
  [...timers.values()][0].fn();
  assert.equal(tooltip.getAttribute('aria-hidden'), 'false');
  assert.equal(tooltip.querySelector('.ui-tooltip-label').textContent, '<script>搜索</script>');
  assert.equal(tooltip.querySelector('script'), null);
  assert.equal(tooltip.style.left, '624px'); assert.equal(tooltip.style.top, '48px');
  assert.equal(button.getAttribute('aria-describedby'), 'checko-tooltip');
  api.hide(); assert.equal(button.getAttribute('aria-describedby'), null);
  api.destroy(); assert.equal(document.querySelector('[role="tooltip"]'), null);
});

test('刷新提示显示上次刷新时间或暂无记录', () => {
  const now = new Date(2026, 10, 16, 19, 8).getTime();
  assert.equal(lastRefreshLabel(now), '上次刷新 11/16 19:08');
  assert.equal(lastRefreshLabel(null), '上次刷新 暂无记录');
});
