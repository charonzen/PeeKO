const members = post => post.memberIds || [post.id];
export function summarizeRefresh(before, after, included = after) {
  const previous = new Map(before.flatMap(post => members(post).map(id => [id, post])));
  const retained = new Set();
  const scoped = included === after ? null : new Set(included);
  let added = 0, updated = 0;
  for (const post of after) {
    const ids = members(post);
    const matches = new Set(ids.map(id => previous.get(id)).filter(Boolean));
    if (!matches.size) { if (!scoped || scoped.has(post)) added++; continue; }
    for (const match of matches) retained.add(match);
    if (scoped && !scoped.has(post)) continue;
    const old = matches.values().next().value;
    const links = new Set([...matches].flatMap(match => match.downloadLinks || []));
    if (ids.some(id => !previous.has(id))
      || (post.downloadLinks || []).some(link => !links.has(link))
      || (matches.size === 1 && (post.title !== old.title || post.poster !== old.poster))) updated++;
  }
  return { added, updated, removed: before.length - retained.size };
}

export function refreshSummaryText(summary, { unread, failed = 0 } = {}) {
  const parts = [];
  if (summary.added) parts.push(`新增 ${summary.added} 部作品`);
  if (summary.updated) parts.push(`更新 ${summary.updated} 部已有作品`);
  if (summary.removed) parts.push(`移出 ${summary.removed} 部作品`);
  if (parts.length && unread !== undefined) parts[0] = `本次${parts[0]}`;
  if (failed) parts.push(`${failed} 个账号刷新失败`);
  if (!parts.length) parts.push('没有发现新内容');
  if (unread > 0 && (failed || unread !== summary.added + summary.updated)) parts.push(`当前未读 ${unread} 部`);
  return `${parts.join('，')}。`;
}
