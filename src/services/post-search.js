import { isFavorite } from './works.js';
import { localDetails } from './work-display.js';
import { matchesWorkSearch } from './work-search-filters.js';

// Published post snapshots are replaced when collection data changes.
const searchIndexes = new WeakMap();
const searchText = value => String(value || '').normalize('NFKC').toLowerCase();

export function selectSearchPosts(state) {
  const query = searchText(state.query).trim();
  const favoritesOnly = state.route === 'starred';
  if (!query && !favoritesOnly) return state.posts;
  if (state.searchFilters) {
    return state.posts.filter(post => (!favoritesOnly || isFavorite(post, state.favorites)) && matchesWorkSearch(post, state.searchFilters, state.searchRegionMatches));
  }
  let index;
  if (query) {
    index = searchIndexes.get(state.posts);
    if (!index) {
      index = state.posts.map(post => {
        const work = localDetails(post);
        return searchText([work.title, work.subtitle, post.title, post.author].join('\n'));
      });
      searchIndexes.set(state.posts, index);
    }
  }
  return state.posts.filter((post, position) =>
    (!favoritesOnly || isFavorite(post, state.favorites)) && (!query || index[position].includes(query))
  );
}
