import { check } from '@tauri-apps/plugin-updater';
import { relaunch as restartApp } from '@tauri-apps/plugin-process';
import { createAppUpdateDialog } from './app-update-dialog.js';
import appConfig from '../../src-tauri/tauri.conf.json' with { type: 'json' };
import { t } from '../services/language.js';
import { createPanelDialog } from '../ui/panel-dialog.js';
import { escapeHtml } from './html.js';
import { icon } from './icons.js';
import { panelMarkup } from './panel-markup.js';
import { settingRow, settingsStatusButton } from './settings-controls.js';

const repositoryUrl = 'https://github.com/charonzen/PeeKO';
const changelogKey = 'peeko.changelogSeen';
const releases = [
  { version:'0.9.3', date:'2026-12-20', updates:[
    ['新增', '其他已订阅账号在评论和楼中楼分享的链接、二维码也会收录。'],
    ['改进', '刷新优先检查新微博和新增评论，旧内容分批补查。'],
    ['修复', '修复部分夸克网盘链接被截断的问题。'],
  ] },
  { version:'0.9.2', date:'2026-12-09', updates:[
    ['新增', '支持在应用内下载更新，校验完成后可以重启安装。'],
    ['改进', '更新记录按版本保留，可查看历史版本。'],
    ['改进', '首次登录提示明确说明如何在 PeeKO 添加想追踪的微博账号。'],
  ] },
  { version:'0.9.1', date:'2026-12-09', updates:[
    ['改进', '首次同步显示已检测的订阅数、当前账号和采集阶段。'],
    ['新增', 'GitHub README 支持简体中文、繁體中文和 English。'],
  ] },
  { version:'0.9.0', date:'2026-12-08', updates:[
    ['新增', '支持繁體中文和 English 界面。'],
    ['新增', '详情显示地区、作品类型、题材及豆瓣和 IMDb 评分。'],
    ['改进', '改进微博短地址解析和影视标题识别。'],
    ['改进', '收藏与取消收藏增加动效，并减少页面重绘。'],
    ['修复', '修正发现页与收藏页切换时的标题残留。'],
  ] },
  { version:'0.5.0', date:'2026-11-28', updates:[
    ['新增', 'PeeKO 首个 GitHub 版本，支持订阅微博账号、浏览更新和收藏作品。'],
  ] },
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
      label:`${label} · ${t('当前版本')} ${appConfig.version}`, checking, glyph:available ? 'chevron-down' : 'refresh',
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

export function createAboutSettings({ root, state, render, invoke, notify, openDownload, storage,
  panel = createPanelDialog({ root }), checkUpdate = check, relaunch = restartApp }) {
  const updateDialog = createAppUpdateDialog({ panel, relaunch, state });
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
          ${releases.map(({ version, date, updates }) => `<article>
            <header class="changelog-release-header">
              <h3>${version}</h3>
              <time datetime="${date}">${date.replaceAll('-', '.')}</time>
            </header>
            <ul>${updates.map(([category, description]) => `<li><span class="changelog-category">${escapeHtml(t(category))}</span><span>${escapeHtml(t(description))}</span></li>`).join('')}</ul>
          </article>`).join('')}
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
      updateDialog.open();
      return;
    }

    state.checkingAppUpdate = true;
    render();
    try {
      const update = await checkUpdate({ timeout:12_000 }).catch(async error => {
        if (await invoke('is_current_github_release').catch(() => false)) return null;
        throw error;
      });
      state.availableAppUpdate = update?.version;
      if (update) {
        updateDialog.setAvailable(update);
        if (state.route === 'settings') updateDialog.open();
      } else {
        notify(t('已是最新版本'));
      }
    } catch {
      notify(t('检查更新失败，请稍后重试'), true);
    } finally {
      state.checkingAppUpdate = false;
      render();
    }
  });

  return { sync:panel.sync, close:() => { if (panel.element) panel.destroy(); } };
}
