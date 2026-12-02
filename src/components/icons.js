// Interaction glyphs come from @untitledui/icons 0.0.23. Douban and IMDb are brand marks.
const names = new Set([
  'check', 'chevron-down', 'arrow-up', 'more', 'import-list', 'export-list',
  'enter', 'arrow-up-right', 'plus', 'trash', 'layout-grid', 'sidebar', 'home',
  'users', 'settings', 'search', 'refresh', 'external', 'close', 'check-circle', 'globe-01',
  'user-01', 'bookmark', 'douban', 'imdb',
]);

export function icon(name) {
  const asset = name === 'user' ? 'user-01' : name;
  if (!names.has(asset)) return '';
  return `<span class="icon design-icon" style="--icon-url:url('/icons/${asset}.svg')" aria-hidden="true"></span>`;
}
