export function workUpdateBadge(notice) {
  return notice ? `<span class="work-update-badge">${notice === 'new' ? '新收录' : '有更新'}</span>` : '';
}
