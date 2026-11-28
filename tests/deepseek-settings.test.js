import test from 'node:test';
import assert from 'node:assert/strict';
import { parseHTML } from 'linkedom';
import { createDeepSeekSettings, deepSeekSetting } from '../src/components/deepseek-settings.js';

test('DeepSeek 设置支持绑定和解绑，输入时显示 Key，设置行不显示 Key', async () => {
  const { document, window } = parseHTML('<html><body></body></html>');
  const state = {};
  const calls = [];
  let pending;
  const panel = {
    open(html) { document.body.innerHTML = html; this.element = document.body.firstElementChild; },
    close() { this.element.remove(); this.element = null; },
  };
  const controller = createDeepSeekSettings({ root:document.body, state, render() {}, panel, notify() {},
    task(_name, action) { pending = action(); return pending; },
    async invoke(command, input) { calls.push([command, input]); return false; }
  });

  await controller.load();
  assert.match(deepSeekSetting(state), /使用 API Key 连接/);
  assert.match(deepSeekSetting(state), />绑定 Key<\/button>/);
  controller.open();
  const input = document.querySelector('input[type="text"]');
  assert.ok(input);
  input.value = 'test-key';
  document.querySelector('form').dispatchEvent(new window.Event('submit', { cancelable:true }));
  await pending;
  assert.equal(panel.element, null);
  assert.match(deepSeekSetting(state), /使用 API Key 连接/);
  assert.match(deepSeekSetting(state), />更换 Key<\/button>/);
  assert.doesNotMatch(deepSeekSetting(state), /test-key/);
  await controller.unbind();
  assert.match(deepSeekSetting(state), />绑定 Key<\/button>/);
  assert.deepEqual(calls, [['deepseek_status', undefined], ['bind_deepseek', { key:'test-key' }], ['unbind_deepseek', undefined]]);
});
