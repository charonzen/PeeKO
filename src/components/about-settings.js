import appConfig from '../../src-tauri/tauri.conf.json' with { type: 'json' };
import { t } from '../services/language.js';
import { createPanelDialog } from '../ui/panel-dialog.js';
import { escapeHtml } from './html.js';
import { icon } from './icons.js';
import { panelMarkup } from './panel-markup.js';
import { settingRow, settingsStatusButton } from './settings-controls.js';

const repositoryUrl = 'https://github.com/charonzen/PeeKO';
const changelogKey = 'peeko.changelogSeen';
const changelogDate = '2026-12-08';
const updates = [
  ['新增', '支持繁體中文和 English 界面。'],
  ['新增', '详情显示地区、作品类型、题材及豆瓣和 IMDb 评分。'],
  ['改进', '改进微博短地址解析和影视标题识别。'],
  ['改进', '收藏与取消收藏增加动效，并减少页面重绘。'],
  ['修复', '修正发现页与收藏页切换时的标题残留。'],
];

export function aboutSetting(state) {
  const checking = state.checkingAppUpdate;
  const available = state.availableAppUpdate;
  const label = checking ? t('正在检查更新') : available ? `${t('查看新版本')} ${available}` : t('检查更新');
  return settingRow({
    id: 'aboutApp',
    title: appConfig.productName,
    leading: '<img class="settings-row-icon" src="/icons/peeko-about.svg" alt="" />',
    content: settingsStatusButton({
      id:'checkAppUpdate', text:available ? label : `${t('版本')} ${appConfig.version}`, tooltip:label,
      label:`${label} · ${t('当前版本')} ${appConfig.version}`, checking, glyph:available ? 'external' : 'refresh',
    }),
  }) + `<button id="openAppChangelog" type="button" class="settings-row settings-action-row" aria-haspopup="dialog">
    <span class="settings-row-copy"><strong>${t('更新了什么')}</strong></span>
    <span class="settings-changelog-trailing" aria-hidden="true">
      ${state.changelogUnread ? '<span class="settings-status-dot is-ready"></span>' : ''}${icon('chevron-down')}
    </span>
  </button>
  <button id="openAppRepository" type="button" class="settings-row settings-action-row" aria-label="${t('在浏览器中打开 GitHub 仓库')}">
    <span class="settings-row-copy"><strong>GitHub</strong></span>
    ${icon('arrow-up-right')}
  </button>`;
}

export function createAboutSettings({ root, state, render, invoke, notify, openDownload, storage, panel = createPanelDialog({ root }) }) {
  state.changelogUnread = storage.getItem(changelogKey) !== appConfig.version;
  function openChangelog() {
    if (panel.element) return;
    state.changelogUnread = false;
    storage.setItem(changelogKey, appConfig.version);
    root.querySelector('#openAppChangelog .settings-status-dot')?.remove();
    panel.open(panelMarkup({ labelledBy:'changelogTitle', content:`
      <div class="ui-panel-card ui-dialog-content changelog-card">
        <header class="ui-panel-header"><h2 id="changelogTitle" tabindex="-1">${t('更新了什么')}</h2></header>
        <section class="changelog-entries ui-scroll-edge-fades" aria-label="${t('更新了什么')}" tabindex="0">
          <header class="changelog-release-header">
            <h3>${appConfig.version}</h3>
            <time datetime="${changelogDate}">${changelogDate.replaceAll('-', '.')}</time>
          </header>
          <ul>${updates.map(([category, description]) => `<li><span class="changelog-category">${escapeHtml(t(category))}</span><span>${escapeHtml(t(description))}</span></li>`).join('')}</ul>
        </section>
      </div>` }), {
      focus:'#changelogTitle', returnFocus:'#openAppChangelog', onDismiss:() => panel.close(),
    });
  }

  root.addEventListener('click', async event => {
    if (event.target.closest('#openAppChangelog')) { openChangelog(); return; }
    if (event.target.closest('#openAppRepository')) {
      void openDownload(repositoryUrl);
      return;
    }
    if (!event.target.closest('#checkAppUpdate') || state.checkingAppUpdate) return;
    if (state.availableAppUpdate) {
      void openDownload(`${repositoryUrl}/tags`);
      return;
    }

    state.checkingAppUpdate = true;
    render();
    try {
      state.availableAppUpdate = await invoke('check_app_update');
      notify(state.availableAppUpdate ? `${t('发现新版本')} ${state.availableAppUpdate}` : t('已是最新版本'));
    } catch (error) {
      notify(typeof error === 'string' ? error : t('检查更新失败，请稍后重试'), true);
    } finally {
      state.checkingAppUpdate = false;
      render();
    }
  });

  return { sync:panel.sync, close:() => { if (panel.element) panel.destroy(); } };
}
