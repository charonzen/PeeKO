import { actionButton, settingSelect, settingRow } from './settings-controls.js';
import { deepSeekSetting } from './deepseek-settings.js';

export function settingsContent(state) {
  const theme = settingRow({ id:'themeLabel', title:'主题', description:'选择 PeeKO 的显示外观',
    content:settingSelect({ id:'themeOptions', label:'主题',
      values:['system', 'light', 'dark'], selected:state.theme, labels:{ system:'跟随系统', light:'浅色', dark:'深色' } }) });
  const linked = state.linkedAccount?.linked;
  const status = linked ? state.linkedAccount.accessReady ? '已登录，接口可用' : '已登录，接口状态待确认' : '尚未登录微博';
  const account = settingRow({ id: 'connectionStatus', title: '微博账号', description: status,
    content: `<div class="connection-actions">${actionButton({ id: 'checkConnectionButton', label: '检测关联状态' })}${actionButton({ id: 'loginWeiboButton', label: linked ? '打开微博' : '登录微博', primary: !linked })}</div>` });
  const range = settingRow({ id: 'contentRangeLabel', title: '更新内容时间范围',
    content: settingSelect({ id: 'contentRangeOptions', label: '更新内容时间范围', values: [30, 60, 90], selected: state.updateRange, unit: '天' }) });
  const interval = settingRow({ id: 'refreshIntervalLabel', title: '自动刷新周期',
    content: settingSelect({ id: 'refreshIntervalOptions', label: '自动刷新周期', values: [3, 6, 12, 24], selected: state.refreshHours, unit: '小时' }) });
  const notifications = settingRow({ id:'notificationLabel', title:'系统通知',
    description:'设置自动刷新时的通知范围',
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
        <p>绑定后可用自然语言搜索。打开影视详情时，AI 会尝试匹配豆瓣条目并补充评分和简介</p>
      </header>
      <div class="settings-section">${deepSeekSetting(state)}</div>
    </div>`;
}
