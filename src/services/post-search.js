import { selectFeedPosts } from './feed-selection.js';
import { isFavorite } from './works.js';
import { localDetails } from './work-display.js';
import { matchesWorkSearch } from './work-search-filters.js';

// Published post snapshots are replaced when collection data changes.
const searchIndexes = new WeakMap();
const latestSelections = new WeakMap();
const searchText = value => String(value || '').normalize('NFKC').toLowerCase();

export function selectSearchPosts(state) {
  const query = searchText(state.query).trim();
  const favoritesOnly = state.route === 'starred';
  const filters = state.searchFilters;
  const source = state.route === 'feed' ? selectFeedPosts(state) : state.posts;
  if (!query && !favoritesOnly && !filters) return source;
  const favoriteKey = favoritesOnly ? [...state.favorites].join(',') : null;
  const regions = filters ? state.searchRegionMatches : undefined;
  const previous = latestSelections.get(state);
  if (previous?.source === source && previous.query === query && previous.favoriteKey === favoriteKey
    && previous.filters === filters && previous.regions === regions) return previous.posts;
  const posts = filters
    ? source.filter(post => (!favoritesOnly || isFavorite(post, state.favorites)) && matchesWorkSearch(post, filters, regions))
    : textResults(source, query, favoritesOnly ? state.favorites : null);
  latestSelections.set(state, { source, query, favoriteKey, filters, regions, posts });
  return posts;
}

function textResults(posts, query, favorites) {
  let index;
  if (query) {
    index = searchIndexes.get(posts);
    if (!index) {
      index = posts.map(post => {
        const work = localDetails(post);
        return searchText([work.title, work.subtitle, post.title, post.author].join('\n'));
      });
      searchIndexes.set(posts, index);
    }
  }
  return posts.filter((post, position) =>
    (!favorites || isFavorite(post, favorites)) && (!query || index[position].includes(query))
  );
}
