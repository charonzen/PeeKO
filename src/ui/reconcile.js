// Preserve keyed cards, loaded images, focus and scroll while updating state.
const key = node => node.nodeType === 1
  ? node.id || (node.dataset.postId && `post:${node.dataset.postId}`) || (node.dataset.route && `route:${node.dataset.route}`)
  : null;
const compatible = (a, b) => a.nodeType === b.nodeType && a.nodeName === b.nodeName && key(a) === key(b);

function patch(current, next) {
  if (current.nodeType === 3) {
    if (current.data !== next.data) current.data = next.data;
    return;
  }
  if (current.nodeType !== 1) return;
  if (current.matches('.poster-card') && current.dataset.renderKey && current.dataset.renderKey === next.dataset.renderKey) return;
  const preserveChildren = next.hasAttribute('data-preserve-children');
  const image = current.matches('.poster-image');
  const samePoster = image && current.dataset.posterUrl === next.dataset.posterUrl;
  const runtime = new Set(['is-loaded', 'is-loaded-without-fade', 'is-scrolled', 'is-open', 'is-content-closing', 'is-closing']);
  for (const attr of [...current.attributes]) {
    if (attr.name === 'inert' && current.matches('.toolbar-more-menu')) continue;
    if (samePoster && ['src', 'data-loaded'].includes(attr.name)) continue;
    if (!next.hasAttribute(attr.name)) current.removeAttribute(attr.name);
  }
  for (const attr of next.attributes) {
    if (attr.name === 'data-preserve-children') continue;
    if (attr.name === 'hidden' && current.matches('.toolbar-more-menu[inert]')) continue;
    let value = attr.value;
    if (attr.name === 'class') value = [...new Set([...value.split(' '), ...[...current.classList].filter(name => runtime.has(name))])].join(' ');
    if (current.getAttribute(attr.name) !== value) current.setAttribute(attr.name, value);
  }
  if (image && !samePoster) { current.removeAttribute('src'); current.removeAttribute('data-loaded'); current.classList.remove('is-loaded', 'is-loaded-without-fade'); }
  const selectedValue = next.matches('.settings-select') ? next.value : undefined;
  if (!preserveChildren) reconcileChildren(current, next);
  if (selectedValue !== undefined && current.value !== selectedValue) current.value = selectedValue;
}

export function reconcileChildren(parent, next) {
  const desiredNodes = [...next.childNodes];
  const keyed = new Map([...parent.childNodes].filter(key).map(node => [key(node), node]));
  if (parent.hasAttribute('data-virtual-grid')) {
    // Remove retired rows before inserting incoming ones, so overlapping cards never move for a range shift.
    const desiredKeys = new Set(desiredNodes.map(key));
    for (const [id, node] of keyed) {
      if (!desiredKeys.has(id)) node.remove();
    }
  }
  let cursor = parent.firstChild;
  for (const desired of desiredNodes) {
    const existing = key(desired) ? keyed.get(key(desired)) : cursor && compatible(cursor, desired) ? cursor : null;
    if (existing && compatible(existing, desired)) {
      if (existing !== cursor) parent.insertBefore(existing, cursor);
      patch(existing, desired);
      cursor = existing.nextSibling;
    } else {
      parent.insertBefore(desired, cursor);
    }
  }
  while (cursor) { const following = cursor.nextSibling; cursor.remove(); cursor = following; }
}

export function renderInto(parent, html) {
  const template = parent.ownerDocument.createElement('template');
  template.innerHTML = html;
  reconcileChildren(parent, template.content);
}
