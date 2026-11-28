const storageKey = 'peeko.unreadWorkUpdates';
const members = post => post.memberIds || [post.id];

export function loadWorkUpdates(storage) {
  try {
    const saved = JSON.parse(storage.getItem(storageKey));
    if (!Array.isArray(saved)) return new Map();
    const entries = saved.map(entry => typeof entry === 'string' ? [entry, 'updated'] : entry);
    return new Map(entries.filter(entry => Array.isArray(entry) && typeof entry[0] === 'string'
      && ['new', 'updated'].includes(entry[1])));
  } catch {
    return new Map();
  }
}

export function saveWorkUpdates(storage, updates) {
  try { storage.setItem(storageKey, JSON.stringify([...updates])); } catch { /* Keep the in-memory state. */ }
}

export function workNotice(post, updates) {
  let notice;
  for (const id of members(post)) {
    const status = updates?.get(id);
    if (status === 'new') return status;
    if (status === 'updated') notice = status;
  }
  return notice;
}

export function countUnreadWorks(posts, updates) {
  if (!updates.size) return 0;
  return posts.reduce((count, post) => count + Number(Boolean(workNotice(post, updates))), 0);
}

export function clearWorkUpdate(post, updates) {
  const remaining = new Map(updates);
  for (const id of members(post)) remaining.delete(id);
  return remaining;
}

export function collectWorkUpdates(before, after, unread) {
  const previous = new Map(before.flatMap(post => members(post).map(id => [id, post])));
  const next = new Map();
  for (const post of after) {
    const ids = members(post);
    for (const id of ids) if (unread.has(id)) next.set(id, unread.get(id));
    const old = [...new Set(ids.map(id => previous.get(id)).filter(Boolean))];
    if (!old.length) {
      next.set(ids[0], 'new');
      continue;
    }
    const newMember = ids.find(id => !previous.has(id));
    if (newMember || post.downloadLinks?.some(url => !old.some(work => work.downloadLinks?.includes(url)))) {
      const id = newMember || ids[0];
      if (next.get(id) !== 'new') next.set(id, 'updated');
    }
  }
  return next;
}
