import test from 'node:test';
import assert from 'node:assert/strict';
import { parseHTML } from 'linkedom';
import { createLayoutPopover, layoutButton } from '../src/components/layout-popover.js';

test('布局菜单默认中档，切换尺寸和标签后保留设置', () => {
  const { document, window } = parseHTML(`<html><body><div id="app">${layoutButton()}</div></body></html>`);
  const root = document.querySelector('#app');
  const button = root.querySelector('#layoutToggle');
  const click = target => target.dispatchEvent(new window.Event('click', { bubbles:true }));
  let stored;
  const storage = { getItem:() => stored, setItem:(_key, value) => { stored = value; } };
  let sizeChanges = 0;
  const controller = createLayoutPopover({ root, storage, onSizeChange:() => sizeChanges++ });
  try {
    assert.equal(root.dataset.posterSize, 'medium');
    assert.equal(root.hasAttribute('data-hide-poster-tags'), false);
    click(button);
    const panel = document.querySelector('#layoutPopover');
    assert.equal(button.getAttribute('aria-expanded'), 'true');
    assert.deepEqual([...panel.querySelectorAll('[data-layout-size]')].map(option => option.textContent), ['小', '中', '大']);
    assert.equal(panel.querySelector('[aria-pressed="true"]').textContent, '中');

    click(panel.querySelector('[data-layout-size="large"]'));
    assert.equal(root.dataset.posterSize, 'large');
    assert.equal(sizeChanges, 1);
    assert.equal(panel.querySelector('[aria-pressed="true"]').textContent, '大');
    click(panel.querySelector('[role="switch"]'));
    assert.equal(root.hasAttribute('data-hide-poster-tags'), true);
    assert.equal(panel.querySelector('[role="switch"]').getAttribute('aria-checked'), 'false');

    const escape = new window.Event('keydown', { bubbles:true, cancelable:true });
    escape.key = 'Escape';
    panel.querySelector('button').dispatchEvent(escape);
    assert.equal(document.querySelector('#layoutPopover'), null);
    assert.equal(button.getAttribute('aria-expanded'), 'false');
  } finally {
    controller.destroy();
  }

  const reopened = createLayoutPopover({ root, storage });
  try {
    assert.equal(root.dataset.posterSize, 'large');
    assert.equal(root.hasAttribute('data-hide-poster-tags'), true);
  } finally {
    reopened.destroy();
  }
});
