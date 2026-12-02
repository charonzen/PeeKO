import { selectFeedPosts } from '../services/feed-selection.js';
import { motionDuration, motionStyle } from './motion-values.js';
import { frameLatest } from './frame-latest.js';
import { renderInto } from './reconcile.js';
import { selectSearchPosts } from '../services/post-search.js';
import { needsWorkRegion, normalizeWorkSearch } from '../services/work-search-filters.js';
import { localDetails } from '../services/work-display.js';
import { isFavorite } from '../services/works.js';

const searchExamples = ['悬疑韩剧', '科幻电影', '犯罪美剧', '爱情日剧', '喜剧电影', '英剧悬疑'];

export function createSearchController({ state, searchOverlay, searchResults, searchStatus = () => '', interpretQuery, matchRegions, hydratePosters, openDetail = () => {}, openResources, openDownload, toggleFavorite, updateGrids = () => {}, closeSources = () => {} }) {
const scheduleResults = frameLatest(updateSearchResults);
let searchVersion = 0;

function clearInterpretation() {
  searchVersion++;
  state.searchPending = false;
  state.searchFilters = null;
  state.searchRegionMatches = null;
  state.searchStatus = '';
}

function setQuery(value) {
  clearInterpretation();
  state.query = value;
}

function updateSearchResults() {
  const results = document.querySelector('#searchOverlay .search-results');
  if (!results || results.closest('.is-content-closing')) return;
  closeSources();
  renderInto(results, searchResults());
  document.getElementById('searchStatus').textContent = searchStatus();
  updateGrids();
  document.querySelector('#searchOverlay .search-dialog-shell')?.classList.toggle('has-value', Boolean(state.query));
  hydratePosters(results);
}

async function matchMissingRegions(filters, current) {
  if (!matchRegions || !filters.regions.length) return;
  const source = state.route === 'feed' ? selectFeedPosts(state) : state.posts;
  const candidates = source.filter(post => (state.route !== 'starred' || isFavorite(post, state.favorites))
    && needsWorkRegion(post, filters));
  if (!candidates.length) return;
  state.searchStatus = '正在核对作品地区…';
  updateSearchResults();
  const matches = new Set();
  let failed = false;
  for (let i = 0; i < candidates.length && current(); i += 24) {
    const batch = candidates.slice(i, i + 24);
    const works = batch.map(post => {
      const details = localDetails(post);
      return [details.lookupTitle.slice(0, 100), details.subtitle.slice(0, 100), details.year ? String(details.year) : null];
    });
    try {
      const result = await matchRegions(filters.regions, works);
      for (const index of Array.isArray(result?.matches) ? result.matches : []) {
        if (Number.isInteger(index) && index >= 0 && index < batch.length) matches.add(batch[index].id);
      }
    } catch {
      failed = true;
    }
  }
  if (!current()) return;
  state.searchRegionMatches = matches;
  state.searchStatus = failed ? '部分作品的地区暂未核对，已显示匹配结果' : '';
}

async function submitSearch(overlay) {
  const query = state.query.trim();
  if (!interpretQuery || state.deepSeekStatus !== 'bound' || !query || state.searchPending || state.searchFilters) return;
  const exact = query.toLowerCase();
  if (selectSearchPosts(state).some(post => [post.title, post.author].some(value => value?.trim().toLowerCase() === exact))) return;
  if ([...query].length > 160) {
    state.searchStatus = '自然语言搜索最多支持 160 字';
    updateSearchResults();
    return;
  }
  scheduleResults.cancel();
  const version = ++searchVersion;
  state.searchPending = true;
  state.searchStatus = '正在理解搜索条件…';
  updateSearchResults();
  const current = () => version === searchVersion && overlay.isConnected && !overlay.classList.contains('is-content-closing');
  try {
    const criteria = await interpretQuery(query);
    if (!current()) return;
    state.searchFilters = criteria?.unsupported ? null : normalizeWorkSearch(criteria);
    state.searchStatus = state.searchFilters ? '' : '可以按片名、年份、地区和类型查找';
    if (matchRegions && state.searchFilters?.regions.length) await matchMissingRegions(state.searchFilters, current);
  } catch (error) {
    if (!current()) return;
    state.searchStatus = typeof error === 'string' ? error : '自然语言搜索暂不可用';
  } finally {
    if (current()) {
      state.searchPending = false;
      updateSearchResults();
    }
  }
}

function openSearch() {
  if (state.searchOpen) return;
  if (state.deepSeekStatus === 'bound') {
    const choices = searchExamples.filter(example => example !== state.searchExample);
    state.searchExample = choices[Math.floor(Math.random() * choices.length)];
  }
  state.searchOpen = true;
  document.querySelector('.desktop-shell')?.insertAdjacentHTML('beforeend', searchOverlay());
  document.querySelector('.workspace')?.setAttribute('inert', '');
  bindSearchEvents();
  updateGrids();
  const overlay = document.querySelector('#searchOverlay');
  overlay.classList.remove('is-open');
  requestAnimationFrame(() => requestAnimationFrame(() => {
    if (!overlay.isConnected || overlay.classList.contains('is-content-closing')) return;
    overlay.classList.add('is-open');
    overlay.querySelector('input')?.focus({ preventScroll: true });
  }));
}

const bound = new WeakSet();
function bindSearchEvents() {
  const current = document.querySelector('#searchOverlay');
  if (!current || bound.has(current)) return;
  bound.add(current);
  const focusSearch = () => document.querySelector('#searchInput')?.focus({ preventScroll: true });
  let composing = false;
  const closeSearch = async () => {
    const overlay = document.querySelector('#searchOverlay');
    if (!overlay || overlay.classList.contains('is-content-closing')) return;
    closeSources();
    scheduleResults.cancel();
    clearInterpretation();
    overlay.querySelector('input')?.blur();
    overlay.classList.add('is-content-closing');
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const style = motionStyle(overlay);
    if (!reduced) await new Promise(resolve => setTimeout(resolve, motionDuration(style, '--motion-dialog-exit-duration', 250)));
    if (!overlay.isConnected) return;
    overlay.classList.add('is-closing');
    if (!reduced) await new Promise(resolve => setTimeout(resolve, motionDuration(style, '--mask-exit-duration', 250)));
    if (!overlay.isConnected) return;
    state.searchOpen = false; state.query = ''; overlay.remove(); hydratePosters(); document.querySelector('.workspace')?.removeAttribute('inert'); document.querySelector('#searchToggle')?.focus();
  };
  document.querySelector('#searchInput')?.addEventListener('input', event => {
    if (event.isComposing) return;
    setQuery(event.target.value); scheduleResults();
  });
  current.querySelector('#searchInput')?.addEventListener('compositionstart', () => { composing = true; });
  current.querySelector('#searchInput')?.addEventListener('compositionend', event => { composing = false; setQuery(event.target.value); scheduleResults(); });
  current.querySelector('#searchClear')?.addEventListener('click', () => { scheduleResults.cancel(); setQuery(''); document.querySelector('#searchInput').value = ''; updateSearchResults(); focusSearch(); });
  current.querySelector('#searchForm')?.addEventListener('submit', event => { event.preventDefault(); if (!composing) void submitSearch(current); });
  document.querySelector('#searchOverlay')?.addEventListener('click', event => {
    const card = event.target.closest('[data-post-id]');
    if (event.target.matches('.search-overlay, .search-backdrop') || (!card && event.target.closest('.search-results'))) {
      closeSearch();
      return;
    }
    if (!event.target.closest('button')) {
      if (card) openDetail(card.dataset.postId, card);
    }
    const resources = event.target.closest('[data-resource-id]');
    if (resources) openResources(resources.dataset.resourceId, resources.dataset.resourceProvider);
    const download = event.target.closest('[data-download-url]');
    const favorite = event.target.closest('[data-favorite-id]');
    if (download) openDownload(download.dataset.downloadUrl);
    if (favorite) toggleFavorite(favorite.dataset.favoriteId); });
  document.querySelector('#searchOverlay')?.addEventListener('keydown', event => {
    if (event.key === 'Escape') { event.preventDefault(); closeSearch(); }

  });
}

return { open: openSearch, bind: bindSearchEvents, reset() {
  scheduleResults.cancel();
  clearInterpretation();
  document.querySelector('#searchOverlay')?.remove();
  state.searchOpen = false; state.query = '';
  document.querySelector('.workspace')?.removeAttribute('inert');
} };
}
