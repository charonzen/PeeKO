// Respond immediately, keep content hidden across layout, then replay page entry.
export function createSidebarMotion(root, { state, beforeToggle = () => {}, onLayout = () => {}, onReveal = () => {}, reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)'), resizeTarget = window, requestFrame = requestAnimationFrame, cancelFrame = cancelAnimationFrame } = {}) {
  let frame = 0, generation = 0;
  function cancel() {
    generation++;
    cancelFrame(frame);
    frame = 0;
    root.querySelector('#workspace')?.classList.remove('is-reflowing');
  }
  function toggle() {
    beforeToggle();
    cancel();
    const workspace = root.querySelector('#workspace');
    const shell = root.querySelector('.desktop-shell');
    const sidebar = root.querySelector('#appSidebar');
    const button = root.querySelector('#sidebarToggle');
    if (!workspace || !shell || !sidebar || !button) return;
    workspace.classList.add('is-reflowing');
    state.sidebarOpen = !state.sidebarOpen;
    shell.classList.toggle('sidebar-collapsed', !state.sidebarOpen);
    sidebar.setAttribute('aria-hidden', String(!state.sidebarOpen));
    sidebar.toggleAttribute('inert', !state.sidebarOpen);
    const label = state.sidebarOpen ? '收起侧边栏' : '展开侧边栏';
    button.setAttribute('aria-expanded', String(state.sidebarOpen));
    button.setAttribute('aria-label', label);
    button.dataset.tooltip = label;
    if (reducedMotion.matches) { try { onLayout(); } finally { cancel(); } return; }
    const run = generation;
    frame = requestFrame(() => {
      frame = 0;
      if (generation !== run) return;
      try { onLayout(); } catch (error) { cancel(); throw error; }
      if (generation !== run) return;
      frame = requestFrame(() => {
        frame = 0;
        if (generation !== run || !workspace.isConnected) return;
        workspace.classList.remove('is-reflowing');
        onReveal();
      });
    });
  }
  function settle() {
    cancel();
    onLayout();
    root.querySelector('#appSidebar')?.getAnimations().forEach(animation => animation.finish());
  }
  resizeTarget.addEventListener('resize', settle);
  reducedMotion.addEventListener('change', settle);
  return { toggle, cancel, destroy() { cancel(); resizeTarget.removeEventListener('resize', settle); reducedMotion.removeEventListener('change', settle); } };
}
