import { performance } from 'node:perf_hooks';
import { parseHTML } from 'linkedom';
import { createViews } from '../src/components/views.js';
import { renderInto } from '../src/ui/reconcile.js';

// DOM-only diagnostic. Timings exclude WebKit layout, paint and image decoding.
for (const count of [200, 1000]) {
  const { document } = parseHTML('<div id="root"></div>');
  const root = document.getElementById('root');
  const state = { sidebarOpen: true, query: '', posts: Array.from({ length: count }, (_, i) => ({ id: String(i), title: `Movie ${i}`, author: 'Alice', poster: `https://example.com/${i}` })), accounts: [], columns: 5, favorites: new Set() };
  const views = createViews(state);
  renderInto(root, views.feedView());
  const cards = [...root.querySelectorAll('.poster-card')];
  const samples = [];
  for (let i = 0; i < 12; i++) {
    state.titleNotice = `Progress ${i}`;
    const start = performance.now(); renderInto(root, views.feedView({ preserveCards: true })); samples.push(performance.now() - start);
  }
  samples.sort((a, b) => a - b);
  const retained = cards.filter(card => card.isConnected).length;
  console.log(JSON.stringify({ cards: count, retained, recreated: count - retained, medianUpdateMs: +samples[6].toFixed(2), maxUpdateMs: +samples.at(-1).toFixed(2) }));
  if (retained !== count) process.exitCode = 1;
}

// Search changing terms against the same records, as when typing into the overlay.
const { selectSearchPosts } = await import('../src/services/post-search.js');
const state = { route:'feed', posts:Array.from({length:20000}, (_, i) => ({
  id:String(i), title:`长标题影视资源 Movie ${i} Season 1`, author:`来源 ${i % 37}`
})), query:'' };
function runSearchBatch() {
  let matches = 0;
  for (let i = 0; i < 20; i++) {
    state.query = `movie ${i}`;
    matches += selectSearchPosts(state).length;
  }
  return matches;
}
const matches = runSearchBatch();
const samples = Array.from({length:15}, () => {
  const start = performance.now();
  if (runSearchBatch() !== matches) throw Error('Search results changed');
  return performance.now() - start;
}).sort((a,b) => a-b);
console.log(JSON.stringify({ searchPosts:state.posts.length, queriesPerBatch:20, matches, medianBatchMs:+samples[7].toFixed(2) }));
