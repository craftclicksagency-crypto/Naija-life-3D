/**
 * Mobile keyboard support: exposes the visual viewport height as --vvh (shrinks when
 * the on-screen keyboard opens, unlike 100vh/100dvh on iOS) and keeps a focused form
 * field visible by scrolling it into view once the keyboard has animated in.
 */
export function installViewportTracking() {
  const root = document.documentElement;
  const vv = window.visualViewport;
  const update = () => {
    const h = vv ? vv.height : window.innerHeight;
    root.style.setProperty('--vvh', `${Math.round(h)}px`);
  };
  update();
  vv?.addEventListener('resize', update);
  window.addEventListener('resize', update);

  const onFocusIn = (e: FocusEvent) => {
    const el = e.target as HTMLElement | null;
    if (!el || !(el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT')) return;
    window.setTimeout(() => el.scrollIntoView({ block: 'center', behavior: 'smooth' }), 300);
  };
  document.addEventListener('focusin', onFocusIn);

  return () => {
    vv?.removeEventListener('resize', update);
    window.removeEventListener('resize', update);
    document.removeEventListener('focusin', onFocusIn);
  };
}
