export function bindScrollEdgeFades(scroller) {
  function sync() {
    const scrollRange = scroller.scrollHeight - scroller.clientHeight;
    scroller.classList.toggle('has-scroll-before', scrollRange > 1 && scroller.scrollTop > 1);
    scroller.classList.toggle('has-scroll-after', scrollRange > 1 && scrollRange - scroller.scrollTop > 1);
  }

  const observer = globalThis.ResizeObserver ? new ResizeObserver(sync) : null;
  observer?.observe(scroller);
  for (const child of scroller.children) observer?.observe(child);
  scroller.addEventListener('scroll', sync, { passive: true });
  sync();

  return () => {
    observer?.disconnect();
    scroller.removeEventListener('scroll', sync);
  };
}
