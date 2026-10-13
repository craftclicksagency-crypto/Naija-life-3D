/**
 * Mobile viewport support: exposes the visual viewport height as --vvh (shrinks when
 * the on-screen keyboard opens, unlike 100vh/100dvh on iOS) and keeps a focused form
 * field visible by scrolling it into view once the keyboard has animated in.
 *
 * The height is recalculated on resize, rotation and when the tab is shown again
 * (visibility restore, back/forward cache), with short follow-up checks because some
 * browsers report the new size a little after the event. Panels sized from --vvh
 * therefore never keep a stale portrait height in landscape (or the reverse).
 */
export function installViewportTracking() {
  const root = document.documentElement;
  const vv = window.visualViewport;
  const update = () => {
    const h = vv ? vv.height : window.innerHeight;
    root.style.setProperty('--vvh', `${Math.round(h)}px`);
  };
  const timers: number[] = [];
  /** Update now and again shortly after (late-reported sizes after rotation/restore). */
  const settle = () => {
    update();
    timers.splice(0).forEach((t) => window.clearTimeout(t));
    for (const ms of [100, 300, 700]) timers.push(window.setTimeout(update, ms));
  };
  const onVisibility = () => {
    if (document.visibilityState === 'visible') settle();
  };
  const orientation = screen.orientation;

  update();
  vv?.addEventListener('resize', update);
  window.addEventListener('resize', update);
  window.addEventListener('orientationchange', settle);
  orientation?.addEventListener?.('change', settle);
  document.addEventListener('visibilitychange', onVisibility);
  window.addEventListener('pageshow', settle);
  window.addEventListener('focus', settle);

  const onFocusIn = (e: FocusEvent) => {
    const el = e.target as HTMLElement | null;
    if (!el || !(el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT')) return;
    window.setTimeout(() => el.scrollIntoView({ block: 'center', behavior: 'smooth' }), 300);
  };
  document.addEventListener('focusin', onFocusIn);

  return () => {
    timers.forEach((t) => window.clearTimeout(t));
    vv?.removeEventListener('resize', update);
    window.removeEventListener('resize', update);
    window.removeEventListener('orientationchange', settle);
    orientation?.removeEventListener?.('change', settle);
    document.removeEventListener('visibilitychange', onVisibility);
    window.removeEventListener('pageshow', settle);
    window.removeEventListener('focus', settle);
    document.removeEventListener('focusin', onFocusIn);
  };
}
