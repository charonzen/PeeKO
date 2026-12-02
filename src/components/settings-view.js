import { aboutSetting } from './about-settings.js';
import { actionButton, settingSelect, settingRow, settingsProfileLink, settingsStatusButton } from './settings-controls.js';
import { deepSeekSetting } from './deepseek-settings.js';

export function settingsContent(state) {
  const theme = settingRow({ id:'themeLabel', title:'主题', description:'选择 PeeKO 的显示外观',
    content:settingSelect({ id:'themeOptions', label:'主题',
      values:['system', 'light', 'dark'], selected:state.theme, labels:{ system:'跟随系统', light:'浅色', dark:'深色' } }) });
  const { linked, accessReady, screenName, uid } = state.linkedAccount || {};
  const checking = state.busy === 'connection';
  const ready = linked && accessReady;
  const status = checking ? '正在检测' : ready ? '连接正常' : linked ? '连接待确认' : '未登录';
  const accountName = screenName || (uid ? `UID ${uid}` : '');
  const account = settingRow({
    id:'connectionStatus', title:'微博账号', description:linked ? '' : '登录后可同步订阅内容',
    descriptionAction:linked
      ? `已登录${accountName ? ` ${settingsProfileLink({ id:'loginWeiboButton', text:accountName })}` : ''}`
      : '',
    content:`<div class="connection-actions">${settingsStatusButton({
      id:'checkConnectionButton', text:status, tooltip:'检测关联状态',
      label:`检测关联状态，${status}`, checking, indicator:ready && !checking,
    })}${linked ? '' : actionButton({ id:'loginWeiboButton', label:'登录微博', primary:true })}</div>`,
  });
  const range = settingRow({ id: 'contentRangeLabel', title: '更新内容时间范围', description:'按发帖时间筛选',
    content: settingSelect({ id: 'contentRangeOptions', label: '更新内容时间范围', values: [30, 60, 90], selected: state.updateRange, unit: '天' }) });
  const interval = settingRow({ id: 'refreshIntervalLabel', title: '自动刷新周期', description:'运行时定期检查更新',
    content: settingSelect({ id: 'refreshIntervalOptions', label: '自动刷新周期', values: [3, 6, 12, 24], selected: state.refreshHours, unit: '小时' }) });
  const notifications = settingRow({ id:'notificationLabel', title:'系统通知',
    description:'选择自动刷新通知范围',
    content:settingSelect({ id:'notificationOptions', label:'系统通知',
      values:['all', 'favorites', 'off'], selected:state.notificationMode,
      labels:{ all:'通知所有', favorites:'仅通知收藏', off:'关闭' } }) });
  return `
    <div class="settings-group"><h2>外观</h2><div class="settings-section">${theme}</div></div>
    <div class="settings-group"><h2>账号</h2><div class="settings-section">${account}</div></div>
    <div class="settings-group"><h2>内容更新</h2><div class="settings-section">${range}${interval}${notifications}</div></div>
    <div class="settings-group">
      <header class="settings-group-heading">
        <h2>AI</h2>
        <p>绑定后可用自然语言找片，并在详情中查看豆瓣和 IMDb 评分、AI 简介</p>
      </header>
      <div class="settings-section">${deepSeekSetting(state)}</div>
    </div>
    <div class="settings-group"><h2>关于</h2><div class="settings-section">${aboutSetting(state)}</div></div>`;
}
