import { t } from '../services/language.js';
import { emptyState } from "./empty-state.js";
import { selectSearchPosts } from "../services/post-search.js";
import { icon } from './icons.js';
import { iconButton } from './icon-button.js';
import { escapeHtml } from './html.js';
import { posterGrid } from './poster-grid.js';
import { workSearchDescription } from '../services/work-search-filters.js';
export function createSearchView(state, { virtual = false } = {}) {
  function searchStatus() {
    return state.searchStatus || (state.searchFilters ? workSearchDescription(state.searchFilters) : '');
  }

  function searchOverlay() {
    if (!state.searchOpen) return "";
    const label = state.route === "starred" ? t("搜索已收藏的标题或订阅账号") : t("搜索标题或订阅账号");
    const example = state.searchExample;
    const aiPlaceholder = example ? `${t('搜片名，或问 AI')}「${t(example)}」` : t('搜片名，或用 AI 找片');
    const placeholder = state.deepSeekStatus === 'bound' ? aiPlaceholder : label;
    return `<div class="search-overlay" id="searchOverlay" role="dialog" aria-label="${t('搜索内容')}">
      <div class="search-backdrop" aria-hidden="true"></div>
      <form class="search-dialog" id="searchForm"><div class="search-dialog-shell ${state.query ? 'has-value' : ''}">
        <span class="search-dialog-icon">${icon('search')}</span>
        <input id="searchInput" type="text" autocomplete="off" aria-label="${label}" aria-describedby="searchStatus" value="${escapeHtml(state.query)}" placeholder="${escapeHtml(placeholder)}" />
        ${iconButton({ id:'searchClear', label:t('清除搜索'), glyph:'close', className:'icon-button search-dialog-clear' })}
      </div><p class="search-status" id="searchStatus" role="status">${escapeHtml(searchStatus())}</p></form>
      <div class="search-results">${searchResults()}</div>
    </div>`;
  }

  function searchResults() {
    if (!state.query.trim() || state.searchPending) return '';
    const posts = selectSearchPosts(state);
    const canTryAI = state.deepSeekStatus === 'bound' && !state.searchFilters && !state.searchStatus;
    const empty = posts.length ? '' : emptyState({ title:t('没有找到相关内容'), className:'search-empty',
      shortcut:canTryAI ? { before:t('按回车'), iconName:'enter', after:t('用 AI 搜索') } : undefined });
    return posterGrid({ id:'searchGrid', mode:'search', posts, state, virtual, empty });
  }

  return { searchOverlay, searchResults, searchStatus };
}
