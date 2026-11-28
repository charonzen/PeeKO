import { convertFileSrc, invoke } from '@tauri-apps/api/core';
import { createPosterLoader } from './poster-loader.js';
export const resolvePosterSource = async url => convertFileSrc(await invoke('fetch_poster', { url }));
const loader = createPosterLoader({
  resolveSource: resolvePosterSource,
});
export const hydratePosters = root => loader.hydrate(root);
window.addEventListener('pagehide', () => loader.dispose(), { once: true });
