import { selectFeedPosts } from '../services/feed-selection.js';
import { fitCoverTags } from './cover-tags.js';
import { isFavorite } from "../services/works.js";
import { renderInto } from './reconcile.js';
import { postCard } from '../components/post-card.js';
import { selectSearchPosts } from '../services/post-search.js';

export function visibleRows(count, { columns, step, top, height }) {
  const rows = Math.ceil(count / columns);
  const first = Math.max(0, Math.min(Math.max(0, rows - 1), Math.floor(top / step) - 1));
  const last = Math.min(rows, Math.max(first + 1, Math.ceil((top + height) / step) + 1));
  return { start: first * columns, end: Math.min(count, last * columns), before: first * step, after: (rows - last) * step };
}

// Reuse one viewport renderer for discovery, favorites and search. Only the
// viewport plus one buffer row contains real cards; nearby spacer space shows placeholders.
export function createVirtualGrids(root, { state, hydrate, requestFrame = requestAnimationFrame, cancelFrame = cancelAnimationFrame, Observer = globalThis.ResizeObserver, readStyle = getComputedStyle } = {}) {
  const grids = new Map();
  let frame = 0;
  let tagLayoutVersion = 0;
  const observer = Observer ? new Observer(entries => {
    for (const entry of entries) {
      const record = grids.get(entry.target);
      if (record && record.width !== entry.contentRect.width) {
        record.width = entry.contentRect.width;
        schedule();
      }
    }
  }) : null;
  function update(onlyMode) {
    for (const [grid] of grids) if (!grid.isConnected || !grid.hasAttribute('data-virtual-grid')) { observer?.unobserve(grid); grids.delete(grid); }
    const favorites = [...state.favorites].join(',');
    for (const grid of root.querySelectorAll('[data-virtual-grid]')) {
      if (!grids.has(grid)) { grids.set(grid, {}); observer?.observe(grid); }
      const record = grids.get(grid);
      const mode = grid.dataset.virtualGrid;
      if (onlyMode && onlyMode !== mode) continue;
      const filters = mode === 'search' ? state.searchFilters : undefined;
      const source = mode === 'search' ? selectSearchPosts(state) : mode === 'feed' ? selectFeedPosts(state) : state.posts;
      const selection = mode === 'search' ? `${state.route}:${state.query.trim().toLowerCase()}:${state.route === 'starred' ? favorites : ''}` : mode === 'starred' ? favorites : '';
      if (record.source !== source || record.selection !== selection || record.filters !== filters) {
        record.posts = mode === 'starred' ? source.filter(post => isFavorite(post, state.favorites)) : source;
        record.source = source;
        record.selection = selection;
        record.rendered = null;
        if (mode === 'search') {
          const query = state.query.trim().toLowerCase();
          if (record.query !== query || record.route !== state.route || record.filters !== filters) grid.closest('.search-results').scrollTop = 0;
          record.query = query; record.route = state.route;
        }
        record.filters = filters;
      }
      if (!record.posts.length) { record.rendered = null; continue; }
      const scroller = grid.closest('.workspace-scroll, .search-results');
      const style = readStyle(grid);
      const rect = grid.getBoundingClientRect();
      const innerWidth = rect.width - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
      const maxCardWidth = parseFloat(style.getPropertyValue('--poster-card-max-width'));
      const gap = parseFloat(style.rowGap);
      if (!(innerWidth > 0 && maxCardWidth > 0 && scroller?.clientHeight > 0)) continue;
      const columns = Math.ceil((innerWidth + gap) / (maxCardWidth + gap));
      const cardWidth = (innerWidth - (columns - 1) * gap) / columns;
      const cssColumns = String(columns);
      if (grid.style.getPropertyValue('--poster-grid-columns') !== cssColumns) {
        grid.style.setProperty('--poster-grid-columns', cssColumns);
      }
      const step = cardWidth * 1.5 + gap;
      const top = scroller.getBoundingClientRect().top - rect.top;
      const range = visibleRows(record.posts.length, { columns, step, top, height: scroller.clientHeight });
      const key = `${range.start}:${range.end}:${range.before}:${range.after}:${scroller.clientHeight}:${favorites}`;
      if (record.rendered === key && record.workUpdates === state.workUpdates) {
        if (record.tagWidth !== cardWidth) {
          record.tagWidth = cardWidth;
          fitCoverTags(grid, readStyle, cardWidth, tagLayoutVersion);
        }
        continue;
      }
      const placeholderBudget = Math.ceil(scroller.clientHeight / step) * columns;
      const spacer = (edge, size, count) => size > 0
        ? `<div id="${grid.id}${edge}" class="virtual-spacer virtual-spacer-${edge.toLowerCase()}" aria-hidden="true" style="height:${Math.max(0, size - gap)}px"><div class="virtual-placeholders">${'<span></span>'.repeat(Math.min(placeholderBudget, count))}</div></div>`
        : '';
      renderInto(grid,
        spacer('Top', range.before, range.start)
        + record.posts.slice(range.start, range.end).map(post => postCard(post, state)).join('')
        + spacer('Bottom', range.after, record.posts.length - range.end));

      if (state.busy && state.busy !== 'favorite') grid.querySelectorAll('button').forEach(button => { button.disabled = true; });
      record.rendered = key;
      record.workUpdates = state.workUpdates;
      record.tagWidth = cardWidth;
      fitCoverTags(grid, readStyle, cardWidth, tagLayoutVersion);
      hydrate(grid);
    }
  }
  function schedule() { if (!frame) frame = requestFrame(() => { frame = 0; update(); }); }
  function scroll(event) { if (event.target.matches?.('.workspace-scroll, .search-results')) schedule(); }
  function remeasureTags() {
    tagLayoutVersion++;
    for (const record of grids.values()) record.tagWidth = undefined;
    schedule();
  }
  const fonts = root.ownerDocument.fonts;
  fonts?.addEventListener('loadingdone', remeasureTags);
  root.addEventListener('scroll', scroll, { capture: true, passive: true });
  return { update, remeasureTags, destroy() { cancelFrame(frame); observer?.disconnect(); grids.clear(); fonts?.removeEventListener('loadingdone', remeasureTags); root.removeEventListener('scroll', scroll, true); } };
}
