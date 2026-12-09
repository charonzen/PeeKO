import { t } from '../services/language.js';
import { dialogHint, floatingInputForm, panelMarkup } from './panel-markup.js';
import { createPanelDialog } from '../ui/panel-dialog.js';
import { actionButton, settingRow } from './settings-controls.js';

export function deepSeekSetting(state) {
  const bound = state.deepSeekStatus === 'bound';
  return settingRow({ id:'deepSeekStatus', title:'DeepSeek', description:t('使用 API Key 连接'),
    leading:'<span class="settings-row-icon deepseek-settings-icon" aria-hidden="true"></span>',
    content:state.deepSeekStatus ? `<div class="connection-actions">
      ${actionButton({ id:'deepSeekBind', label:bound ? t('更换 Key') : t('绑定 Key'), primary:!bound })}
      ${bound ? actionButton({ id:'deepSeekUnbind', label:t('解除绑定') }) : ''}
    </div>` : '' });
}

export function createDeepSeekSettings({ root, state, render, task, invoke, notify, panel = createPanelDialog({ root }) }) {
  async function load() {
    try { state.deepSeekStatus = await invoke('deepseek_status') ? 'bound' : 'unbound'; }
    catch { state.deepSeekStatus = 'unavailable'; }
    render();
  }

  function open() {
    if (state.busy || panel.element) return;
    const content = floatingInputForm({ label:'DeepSeek API Key' }) + dialogHint;
    panel.open(panelMarkup({ label:'绑定 DeepSeek API Key', content }), { returnFocus:'#deepSeekBind', onDismiss:() => panel.close(), dismissible:() => !state.busy });
    const overlay = panel.element;
    overlay?.querySelector('form').addEventListener('submit', event => {
      event.preventDefault();
      if (state.busy) return;
      const input = event.currentTarget.querySelector('input');
      const key = input.value.trim();
      if (!key) { notify('请输入 DeepSeek API Key', true); return; }
      void task('deepseek', async () => {
        await invoke('bind_deepseek', { key });
        input.value = '';
        state.deepSeekStatus = 'bound';
        if (panel.element === overlay) await panel.close();
        notify('DeepSeek 已绑定');
      });
    });
  }

  return {
    load, open,
    unbind() {
      return task('deepseekUnbind', async () => {
        await invoke('unbind_deepseek');
        state.deepSeekStatus = 'unbound';
        notify('已解除 DeepSeek 绑定');
      });
    },
    sync() {
      if (!panel.element) return;
      panel.sync();
      const form = panel.element.querySelector('form');
      const busy = Boolean(state.busy);
      form.querySelector('input').readOnly = busy;
      form.setAttribute('aria-busy', String(busy));
    },
    reset() { if (panel.element) panel.destroy({ focus:false }); }
  };
}
