import { languageOptions, t } from '../services/language.js';
import { moreMenu } from './window-toolbar.js';
import { aboutSetting } from './about-settings.js';
import { actionButton, settingSelect, settingRow, settingsProfileLink, settingsStatusButton } from './settings-controls.js';
import { notificationControls, notificationStatusLabel } from './notification-settings.js';
import { deepSeekSetting } from './deepseek-settings.js';

export function settingsContent(state) {
  const theme = settingRow({ id:'themeLabel', title:t('主题'), description:t('选择 PeeKO 的显示外观'),
    content:settingSelect({ id:'themeOptions', label:t('主题'),
      values:['system', 'light', 'dark'], selected:state.theme, labels:{ system:t('跟随系统'), light:t('浅色'), dark:t('深色') } }) });
  const language = settingRow({ id:'languageLabel', title:t('语言'),
    content:settingSelect({ id:'languageOptions', label:t('语言'), values:Object.keys(languageOptions),
      selected:state.language, labels:{ ...languageOptions, system:t('跟随系统') } }) });
  const { linked, accessReady, screenName, uid } = state.linkedAccount || {};
  const checking = state.busy === 'connection';
  const ready = linked && accessReady;
  const status = checking ? t('正在检测') : ready ? t('连接正常') : linked ? t('连接待确认') : t('未登录');
  const accountName = screenName || (uid ? `UID ${uid}` : '');
  const accountActions = ready
    ? settingsStatusButton({
      id:'checkConnectionButton', text:status, tooltip:t('检测关联状态'),
      label:`${t('检测关联状态')} · ${status}`, checking, indicator:ready && !checking,
    })
    : actionButton({ id:'loginWeiboButton', label:t(linked ? '继续登录' : '关联微博'), primary:true });
  const account = settingRow({
    id:'connectionStatus', title:t('微博账号'), description:ready ? '' : t(linked ? '微博连接待验证，登录后可同步订阅内容' : '登录后可同步订阅内容'),
    descriptionAction:ready
      ? `${t('已登录')}${accountName ? ` ${settingsProfileLink({ id:'loginWeiboButton', text:accountName })}` : ''}`
      : '',
    content:`<div class="connection-actions">${accountActions}${ready
      ? moreMenu('account', t('微博账号操作'), `<button id="unlinkWeiboButton" class="destructive-button" type="button">${t('解除关联')}</button>`)
      : ''}</div>`,
  });
  const range = settingRow({ id: 'contentRangeLabel', title: t('更新内容时间范围'), description:t('按发帖时间筛选'),
    content: settingSelect({ id: 'contentRangeOptions', label: t('更新内容时间范围'), values: [30, 60, 90], selected: state.updateRange, unit: t('天') }) });
  const interval = settingRow({ id: 'refreshIntervalLabel', title: t('自动刷新周期'), description:t('运行时定期检查更新'),
    content: settingSelect({ id: 'refreshIntervalOptions', label: t('自动刷新周期'), values: [3, 6, 12, 24], selected: state.refreshHours, unit: t('小时') }) });
  const notifications = settingRow({ id:'notificationLabel', title:t('系统通知'),
    description:notificationStatusLabel(state.notificationPermission),
    content:notificationControls(state) });
  return `
    <div class="settings-group"><h2>${t('外观')}</h2><div class="settings-section">${theme}${language}</div></div>
    <div class="settings-group"><h2>${t('账号')}</h2><div class="settings-section">${account}</div></div>
    <div class="settings-group"><h2>${t('内容更新')}</h2><div class="settings-section">${range}${interval}${notifications}</div></div>
    <div class="settings-group">
      <header class="settings-group-heading">
        <h2>AI</h2>
        <p>${t('绑定后可用自然语言找片，并在详情中查看豆瓣和 IMDb 评分、AI 简介')}</p>
      </header>
      <div class="settings-section">${deepSeekSetting(state)}</div>
    </div>
    <div class="settings-group"><h2>${t('关于')}</h2><div class="settings-section">${aboutSetting(state)}</div></div>`;
}
