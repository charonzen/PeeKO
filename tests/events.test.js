import test from 'node:test';
import assert from 'node:assert/strict';
import { parseHTML } from 'linkedom';
import { createAppEvents } from '../src/ui/events.js';

test('启动检测和后台任务不禁用侧边栏开关，数据操作仍受忙碌状态保护', () => {
  const { document, window } = parseHTML('<div id="app"><button id="sidebarToggle"></button><button id="refreshButton"></button></div>');
  const previous = globalThis.document;
  globalThis.document = document;
  let toggles = 0;
  try {
    const bind = createAppEvents({ app: document.querySelector('#app'), state: { busy: 'connection' }, search: { bind() {} }, toggleSidebar: () => toggles++ });
    bind();
    assert.equal(document.querySelector('#sidebarToggle').disabled, false);
    assert.equal(document.querySelector('#refreshButton').disabled, true);
    document.querySelector('#sidebarToggle').dispatchEvent(new window.Event('click'));
    assert.equal(toggles, 1);
  } finally { globalThis.document = previous; }
});

test('主题选择器在后台刷新时仍可点击并传递所选主题', () => {
  const { document, window } = parseHTML('<div id="app"><select id="themeOptions" class="settings-select"><option value="dark" selected>深色</option></select></div>');
  const previous = globalThis.document;
  globalThis.document = document;
  let selected;
  try {
    const app = document.querySelector('#app');
    createAppEvents({ app, state:{ busy:'refresh' }, search:{ bind() {} }, changeTheme: value => { selected = value; } })();
    const select = app.querySelector('select');
    assert.equal(select.disabled, false);
    select.dispatchEvent(new window.Event('change'));
    assert.equal(selected, 'dark');
  } finally { globalThis.document = previous; }
});

test('内容区 Header 同步当前滚动位置，回到顶部时清除滚动状态', () => {
  const { document, window } = parseHTML('<div id="app"><main class="workspace"><header class="titlebar"><button id="backToTop" inert></button></header><div class="workspace-scroll"></div></main></div>');
  const previous = globalThis.document;
  let previousRequest;
  const previousCancel = window.cancelAnimationFrame;

  globalThis.document = document;
  try {
    const app = document.querySelector('#app');
    const workspace = app.querySelector('.workspace-scroll');
    const header = app.querySelector('.titlebar');
    const button = header.querySelector('button');
    Object.defineProperty(workspace, 'clientHeight', { value:720 });
    let frame;
    previousRequest = window.requestAnimationFrame;
    window.requestAnimationFrame = callback => { frame = callback; return 1; };
    window.cancelAnimationFrame = () => {};

    const bind = createAppEvents({ app, state:{}, search:{ bind() {} } });
    workspace.scrollTop = 120;
    bind();
    assert.equal(header.classList.contains('is-scrolled'), true);
    assert.equal(workspace.classList.contains('has-scroll-before'), true);
    assert.equal(button.hasAttribute('inert'), true);
    workspace.scrollTop = 720;
    workspace.dispatchEvent(new window.Event('scroll'));
    assert.equal(button.hasAttribute('inert'), false);
    button.dispatchEvent(new window.Event('click'));
    frame(0);
    frame(60);
    assert.equal(Math.round(workspace.scrollTop), 450);
    frame(70);
    assert.equal(Math.round(workspace.scrollTop), 360);
    workspace.dispatchEvent(new window.Event('scroll'));
    assert.equal(button.hasAttribute('inert'), false);
    bind();
    frame(100);
    const earlyBrakingPosition = workspace.scrollTop;
    frame(125);
    const lateBrakingPosition = workspace.scrollTop;
    frame(150);
    assert.ok(workspace.scrollTop > 0);
    assert.ok(earlyBrakingPosition - lateBrakingPosition > lateBrakingPosition - workspace.scrollTop);
    const glideStartTime = 70 + 240 * Math.log(20) / 8.55;
    frame(glideStartTime);
    assert.equal(Math.round(workspace.scrollTop), 120);
    const startGlide = workspace.scrollTop;
    frame(glideStartTime + 20);
    assert.ok(Math.abs((startGlide - workspace.scrollTop) / 20 - 9 * .05) < .02);
    frame(650);
    assert.ok(workspace.scrollTop > 0 && workspace.scrollTop < 5);
    frame(700);
    assert.equal(workspace.scrollTop, 0);
    workspace.dispatchEvent(new window.Event('scroll'));
    assert.equal(header.classList.contains('is-scrolled'), false);
    assert.equal(workspace.classList.contains('has-scroll-before'), false);
    assert.equal(button.hasAttribute('inert'), true);
    workspace.scrollTop = 1440;
    workspace.dispatchEvent(new window.Event('scroll'));
    button.click();
    frame(0);
    frame(60);
    assert.equal(Math.round(workspace.scrollTop), 1170);
    frame(70);
    assert.equal(Math.round(workspace.scrollTop), 1080);
    frame(glideStartTime + 80);
    assert.equal(Math.round(workspace.scrollTop), 120);
  } finally {
    window.requestAnimationFrame = previousRequest;
    window.cancelAnimationFrame = previousCancel;

    globalThis.document = previous;
  }
});
