import { t } from './language.js';

export function formatCollectionProgress(progress) {
  switch (progress.stage) {
    case 'checking': return '正在检查微博登录状态';
    case 'profile': return '已识别账号，正在读取微博';
    case 'resolving': return '正在识别微博账号';
    case 'fetching': return t('正在读取第 {page} 页微博').replace('{page}', progress.page)
      + (progress.completed ? ` · ${t('已处理 {count} 条').replace('{count}', progress.completed)}` : '');
    case 'enriching': return t('正在检查第 {page} 页下载链接').replace('{page}', progress.page)
      + ` · ${t('{completed}/{total} 条').replace('{completed}', progress.completed).replace('{total}', progress.total)}`;
    case 'saving': return `正在保存账号和 ${progress.completed} 条微博`;
    default: return `正在抓取 ${progress.screenName || progress.uid || '微博内容'}`;
  }
}

export function createRefreshProgress() {
  const active = new Map();
  let completed = 0;
  let total = 0;
  return {
    update(event) {
      if (event.stage === 'refresh-start') {
        active.clear();
        completed = 0;
        total = event.totalAccounts;
        return;
      }
      if (event.stage === 'account-complete') {
        completed = event.completedAccounts;
        active.delete(String(event.uid));
        return;
      }
      const uid = String(event.uid);
      if (!event.stage) active.set(uid, { screenName:event.screenName, event });
      else if (active.has(uid) && ['fetching', 'enriching'].includes(event.stage)) active.get(uid).event = event;
    },
    text(accountIndex = 0) {
      const current = [...active.values()];
      const account = current.length ? current[accountIndex % current.length] : undefined;
      const count = t('已检测 {completed}/{total} 个订阅').replace('{completed}', completed).replace('{total}', total);
      if (!account) return total && completed === total ? `${count} · ${t('正在整理同步结果')}` : t('正在验证微博连接…');
      const stage = account.event.stage ? formatCollectionProgress(account.event) : t('正在检测');
      return `${count} · ${account.screenName} · ${stage}`;
    },
  };
}
