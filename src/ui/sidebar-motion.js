import { motionDuration, motionStyle } from './motion-values.js';

const movingContent = '.titlebar > *, .poster-grid > .poster-card, .poster-grid > .empty-state, .workspace-scroll > :not(.poster-grid)';

function measure(workspace, sidebar, button) {
  const viewport = workspace.getBoundingClientRect();
  const positions = new Map([[sidebar, sidebar.getBoundingClientRect()], [button, button.getBoundingClientRect()]]);
  for (const element of workspace.querySelectorAll(movingContent)) {
    const rect = element.getBoundingClientRect();
    if (rect.bottom > viewport.top && rect.top < viewport.bottom) {
      positions.set(element.dataset.postId ?? element, rect);
    }
  }
  return positions;
}

export function createSidebarMotion(root, { state, beforeToggle = () => {}, onLayout = () => {}, reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)'), resizeTarget = window, readStyle = motionStyle } = {}) {
  const animations = new Set();
  function cancel() {
    for (const animation of animations) animation.cancel();
    animations.clear();
  }

  function play(element, keyframes, options) {
    const animation = element.animate(keyframes, options);
    animations.add(animation);
    const cleanup = () => animations.delete(animation);
    animation.finished.then(cleanup, cleanup);
  }

  function toggle() {
    const workspace = root.querySelector('#workspace');
    const shell = root.querySelector('.desktop-shell');
    const sidebar = root.querySelector('#appSidebar');
    const button = root.querySelector('#sidebarToggle');
    if (!workspace || !shell || !sidebar || !button) return;

    beforeToggle();
    const previous = reducedMotion.matches ? null : measure(workspace, sidebar, button);
    cancel();
    state.sidebarOpen = !state.sidebarOpen;
    shell.classList.toggle('sidebar-collapsed', !state.sidebarOpen);
    sidebar.setAttribute('aria-hidden', String(!state.sidebarOpen));
    sidebar.toggleAttribute('inert', !state.sidebarOpen);
    const label = state.sidebarOpen ? '收起侧边栏' : '展开侧边栏';
    button.setAttribute('aria-expanded', String(state.sidebarOpen));
    button.setAttribute('aria-label', label);
    button.dataset.tooltip = label;
    onLayout();
    if (!previous) return;

    const style = readStyle(shell);
    const duration = motionDuration(style, '--sidebar-slide-duration', 420);
    const easing = style?.getPropertyValue('--sidebar-slide-easing').trim() || 'cubic-bezier(.35, 0, .2, 1)';
    const elements = [button, ...workspace.querySelectorAll(movingContent)];
    // Read target positions before applying transforms so the virtual grid
    // and subsequent measurements use the committed responsive layout.
    const moves = elements.flatMap(element => {
      const from = previous.get(element.dataset.postId ?? element);
      if (!from || !element.animate) return [];
      const to = element.getBoundingClientRect();
      if (!to.width || !to.height) return [];
      const x = from.left - to.left;
      const y = from.top - to.top;
      const scale = element.classList.contains('poster-card') ? from.width / to.width : 1;
      if (Math.abs(x) < 0.5 && Math.abs(y) < 0.5 && Math.abs(scale - 1) < 0.001) return [];
      return [{ element, x, y, scale }];
    });
    const options = { duration, easing };
    if (shell.animate) {
      const from = Math.max(0, previous.get(sidebar).right - workspace.getBoundingClientRect().left);
      const to = state.sidebarOpen ? sidebar.offsetWidth : 0;
      // Sidebar, tint and clip all read this one animated coordinate.
      play(shell, [
        { '--sidebar-edge': `${from}px` },
        { '--sidebar-edge': `${to}px` }
      ], options);
    }
    for (const { element, x, y, scale } of moves) {
      play(element, [
        { translate: `${x}px ${y}px`, scale, transformOrigin:'top left' },
        { translate:'0px 0px', scale:1, transformOrigin:'top left' }
      ], options);
    }
  }

  resizeTarget.addEventListener('resize', cancel);
  reducedMotion.addEventListener('change', cancel);
  return { toggle, cancel, destroy() {
    cancel();
    resizeTarget.removeEventListener('resize', cancel);
    reducedMotion.removeEventListener('change', cancel);
  } };
}
