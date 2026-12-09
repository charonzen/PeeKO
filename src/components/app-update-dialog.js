import { t } from '../services/language.js';
import { escapeHtml } from './html.js';
import { panelMarkup } from './panel-markup.js';
import { renderInto } from '../ui/reconcile.js';

export function createAppUpdateDialog({ panel, relaunch, state }) {
  let update;
  let phase = 'available';
  let received = 0;
  let total = 0;
  let error = '';
  const running = () => phase === 'downloading' || phase === 'installing';
  const root = () => panel.element?.querySelector('#appUpdateControls');

  function updateProgress() {
    const progress = root()?.querySelector('progress');
    if (!progress) return;
    if (!total) return;
    const percent = Math.min(100, Math.floor(received * 100 / total));
    progress.value = percent;
    root().querySelector('#appUpdatePercent').textContent = `${percent}%`;
  }

  function render() {
    const controls = root();
    if (!controls) return;
    const label = {
      available:error ? '重试下载' : '下载更新',
      downloading:'正在下载更新…',
      ready:'重启并更新',
      installing:'正在安装更新…',
      installed:'重新打开 PeeKO',
    }[phase];
    const status = phase === 'ready'
      ? `<p class="settings-dialog-description" role="status">${t('更新已下载，可以重启安装。')}</p>` : '';
    const progress = phase === 'downloading'
      ? `<div class="app-update-progress"><progress max="100" aria-label="${t('下载进度')}"></progress><span id="appUpdatePercent"></span></div>` : '';
    renderInto(controls, `${status}${progress}${error ? `<p class="dialog-error" role="alert">${escapeHtml(error)}</p>` : ''}
      <footer class="connection-actions">
        <button id="appUpdateLater" class="secondary-button" type="button"${running() ? ' disabled' : ''}>${t('稍后')}</button>
        <button id="appUpdateAction" class="primary-button" type="button"${running() ? ' disabled' : ''}>${t(label)}</button>
      </footer>`);
    updateProgress();
  }

  async function download() {
    phase = 'downloading';
    received = total = 0;
    render();
    try {
      await update.download(({ event, data }) => {
        if (event === 'Started') total = data.contentLength || 0;
        if (event === 'Progress') received += data.chunkLength;
        updateProgress();
      }, { timeout:120_000 });
      phase = 'ready';
    } catch {
      phase = 'available';
      error = t('下载或验证更新失败，请重试。');
    }
    render();
    root()?.querySelector('#appUpdateAction')?.focus({ preventScroll:true });
  }

  async function install() {
    if (state.busy) {
      error = t('请等当前任务结束后再更新。');
      render();
      return;
    }
    const alreadyInstalled = phase === 'installed';
    phase = 'installing';
    state.installingAppUpdate = true;
    render();
    let installed = alreadyInstalled;
    try {
      if (!installed) await update.install();
      installed = true;
      await relaunch();
    } catch {
      phase = installed ? 'installed' : 'ready';
      error = t(installed ? '更新已安装，请重新打开 PeeKO。' : '安装更新失败，请重试。');
      render();
      root()?.querySelector('#appUpdateAction')?.focus({ preventScroll:true });
    } finally {
      state.installingAppUpdate = false;
    }
  }

  return {
    setAvailable(value) { update = value; },
    open() {
      if (!update || panel.element) return;
      panel.open(panelMarkup({ labelledBy:'appUpdateTitle', content:`
        <div class="ui-panel-card ui-dialog-content app-update-card">
          <header class="ui-panel-header"><h2 id="appUpdateTitle">${t('发现新版本')} ${escapeHtml(update.version)}</h2></header>
          ${update.body ? `<div class="app-update-notes ui-scroll-edge-fades" tabindex="0">${escapeHtml(update.body)}</div>` : ''}
          <div id="appUpdateControls" class="app-update-controls"></div>
        </div>` }), {
        focus:'#appUpdateAction', returnFocus:'#checkAppUpdate',
        onDismiss:() => panel.close(), dismissible:() => !running(),
      });
      render();
      root()?.addEventListener('click', event => {
        if (running()) return;
        if (event.target.closest('#appUpdateLater')) { void panel.close(); return; }
        if (!event.target.closest('#appUpdateAction')) return;
        error = '';
        if (phase === 'available') void download();
        else void install();
      });
    },
  };
}
