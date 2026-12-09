import { t } from '../services/language.js';
import { actionButton, settingSelect } from './settings-controls.js';

export function notificationStatusLabel(permission) {
  if (permission === 'granted') return t('系统已允许通知');
  if (permission === 'denied') return t('系统通知权限已关闭');
  if (permission === 'prompt') return t('尚未允许系统通知');
  return t('选择自动刷新通知范围');
}

function permissionButton(permission) {
  return actionButton({ id:'enableSystemNotifications', label:t(permission === 'denied' ? '打开系统设置' : '开启通知'), primary:true });
}

export function notificationControls(state) {
  if (state.notificationPermission !== 'granted') return permissionButton(state.notificationPermission);
  return settingSelect({ id:'notificationOptions', label:t('通知范围'),
    values:['all', 'favorites', 'off'], selected:state.notificationMode,
    labels:{ all:t('通知所有'), favorites:t('仅通知收藏'), off:t('关闭') } });
}

export function notificationOnboarding(state, hasVisiblePosts) {
  if (!state.notificationOffer || !hasVisiblePosts || !state.lastRefreshAt || state.busy
    || !state.notificationPermission || state.notificationPermission === 'unavailable') return '';
  return `<section id="notificationOnboarding" class="notification-onboarding" aria-labelledby="notificationOnboardingTitle">
    <div><strong id="notificationOnboardingTitle">${t('开启更新通知')}</strong><p>${t('在自动刷新发现新内容时收到提醒')}</p></div>
    <div class="connection-actions">${actionButton({ id:'skipNotificationOnboarding', label:t('暂不') })}${permissionButton(state.notificationPermission)}</div>
  </section>`;
}
