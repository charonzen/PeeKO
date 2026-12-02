import appConfig from '../../src-tauri/tauri.conf.json' with { type: 'json' };
import { icon } from './icons.js';
import { settingRow, settingsStatusButton } from './settings-controls.js';

const repositoryUrl = 'https://github.com/charonzen/PeeKO';

export function aboutSetting(state) {
  const checking = state.checkingAppUpdate;
  const available = state.availableAppUpdate;
  const label = checking ? '正在检查更新' : available ? `查看新版本 ${available}` : '检查更新';
  return settingRow({
    id: 'aboutApp',
    title: appConfig.productName,
    leading: '<img class="settings-row-icon" src="/icons/peeko-about.svg" alt="" />',
    content: settingsStatusButton({
      id:'checkAppUpdate', text:available ? label : `版本 ${appConfig.version}`, tooltip:label,
      label:`${label}，当前版本 ${appConfig.version}`, checking, glyph:available ? 'external' : 'refresh',
    }),
  }) + `<button id="openAppRepository" type="button" class="settings-row settings-action-row" aria-label="在浏览器中打开 GitHub 仓库">
    <span class="settings-row-copy"><strong>GitHub</strong></span>
    ${icon('arrow-up-right')}
  </button>`;
}

export function createAboutSettings({ root, state, render, invoke, notify, openDownload }) {
  root.addEventListener('click', async event => {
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
      notify(state.availableAppUpdate ? `发现新版本 ${state.availableAppUpdate}` : '已是最新版本');
    } catch (error) {
      notify(typeof error === 'string' ? error : '检查更新失败，请稍后重试', true);
    } finally {
      state.checkingAppUpdate = false;
      render();
    }
  });
}
