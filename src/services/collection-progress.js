export function formatCollectionProgress(progress) {
  switch (progress.stage) {
    case 'checking': return '正在检查微博登录状态';
    case 'profile': return '已识别账号，正在读取微博';
    case 'resolving': return '正在识别微博账号';
    case 'fetching': return `正在读取第 ${progress.page} 页微博${progress.completed ? ` · 已处理 ${progress.completed} 条` : ''}`;
    case 'enriching': return `正在检查第 ${progress.page} 页下载链接 · ${progress.completed}/${progress.total} 条`;
    case 'saving': return `正在保存账号和 ${progress.completed} 条微博`;
    default: return `正在抓取 ${progress.screenName || progress.uid || '微博内容'}`;
  }
}
