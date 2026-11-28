import { postCard } from './post-card.js';

// The same shell is used for eager rendering and for viewport-managed cards.
export function posterGrid({ id, mode, posts, state, virtual, className = '', empty = '', preserve = false }) {
  const virtualized = virtual && posts.length > 0;
  const keepChildren = preserve || virtualized;
  const classes = className ? `poster-grid ${className}` : 'poster-grid';
  const contents = keepChildren ? '' : posts.length ? posts.map(post => postCard(post, state)).join('') : empty;
  return `<section id="${id}" class="${classes}"${virtualized ? ` data-virtual-grid="${mode}"` : ''}${keepChildren ? ' data-preserve-children="true"' : ''}>${contents}</section>`;
}
