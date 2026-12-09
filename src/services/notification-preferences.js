import { t } from './language.js';

const modeKey = 'peeko.notificationMode';
const offerKey = 'peeko.notificationOnboarding';
const modes = new Set(['all', 'favorites', 'off']);

export function createNotificationPreferences({ state, storage, invoke, render, notify }) {
  const saved = storage.getItem(modeKey);
  state.notificationMode = modes.has(saved) ? saved : 'all';
  state.notificationOffer = storage.getItem(offerKey) === 'pending';
  if (state.notificationOffer) state.notificationMode = 'off';
  let changingPermission = false;
  let pendingMode;

  function initialize(raw) {
    if (!storage.getItem(offerKey) && !saved && !raw.lastRefreshAt && !raw.posts.length) {
      storage.setItem(offerKey, 'pending');
      state.notificationOffer = true;
      state.notificationMode = 'off';
    }
  }

  function setMode(mode) {
    pendingMode = undefined;
    storage.setItem(modeKey, mode);
    storage.setItem(offerKey, 'done');
    state.notificationMode = mode;
    state.notificationOffer = false;
  }

  async function syncPermission() {
    const value = await invoke('notification_permission', { request:false }).catch(() => 'unavailable');
    if (changingPermission) return;
    if (value === 'granted' && pendingMode) {
      state.notificationPermission = value;
      setMode(pendingMode);
      notify(t('通知设置已更新'));
      return;
    }
    if (state.notificationPermission === value) return;
    state.notificationPermission = value;
    if (state.route === 'settings' || (state.route === 'feed' && state.notificationOffer && state.posts.length)) render();
  }

  async function enable(mode = state.notificationMode === 'off' ? 'all' : state.notificationMode) {
    if (changingPermission) return;
    changingPermission = true;
    const wasDenied = state.notificationPermission === 'denied';
    try {
      const permission = await invoke('notification_permission', { request:true });
      state.notificationPermission = permission;
      if (permission === 'denied') {
        if (wasDenied) {
          await invoke('open_notification_settings');
          pendingMode = mode;
        }
        render();
        return;
      }
      if (permission !== 'granted') {
        notify(t('系统通知权限暂不可用'), true);
        return;
      }
      setMode(mode);
      notify(t('通知设置已更新'));
    } catch {
      notify(t('系统通知权限暂不可用'), true);
    } finally {
      changingPermission = false;
    }
  }

  function changeMode(mode) {
    if (!modes.has(mode)) return;
    if (mode !== 'off' && (state.notificationPermission === 'prompt' || state.notificationPermission === 'denied')) {
      render();
      return enable(mode);
    }
    setMode(mode);
    notify(t('通知设置已更新'));
  }

  function skip() {
    setMode('off');
    render();
  }

  return { initialize, syncPermission, changeMode, enable, skip };
}
