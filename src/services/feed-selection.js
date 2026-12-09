import { workNotice } from './work-updates.js';

export const unreadFeedFilter = 'unread';

const selections = new WeakMap();

export function selectedFeedFilter(state) {
  const uid = state.feedFilter;
  if (uid === unreadFeedFilter) return uid;
  return uid && state.accounts?.some(account => String(account.uid) === uid) ? uid : '';
}

export function selectFeedPosts(state) {
  const uid = selectedFeedFilter(state);
  if (!uid) return state.posts;
  const previous = selections.get(state);
  const updates = uid === unreadFeedFilter ? state.workUpdates : undefined;
  if (previous?.uid === uid && previous.source === state.posts && previous.updates === updates) return previous.posts;
  if (uid === unreadFeedFilter) {
    const posts = state.posts.filter(post => workNotice(post, updates));
    selections.set(state, { uid, source:state.posts, updates, posts });
    return posts;
  }
  const matches = [];
  for (const post of state.posts) {
    const latest = (post.sources || [post]).find(source => String(source.accountUid) === uid);
    if (latest) matches.push({ post, date:Date.parse(latest.date) || 0 });
  }
  matches.sort((a, b) => b.date - a.date);
  const posts = matches.map(({ post }) => post);
  selections.set(state, { uid, source:state.posts, posts });
  return posts;
}

export function feedOptionCounts(state) {
  const counts = Object.fromEntries(state.accounts.map(account => [String(account.uid), 0]));
  counts[''] = state.posts.length;
  counts[unreadFeedFilter] = 0;
  for (const post of state.posts) {
    if (workNotice(post, state.workUpdates)) counts[unreadFeedFilter]++;
    const authors = new Set((post.sources || [post]).map(source => String(source.accountUid)));
    for (const uid of authors) {
      if (Object.hasOwn(counts, uid)) counts[uid]++;
    }
  }
  return counts;
}
