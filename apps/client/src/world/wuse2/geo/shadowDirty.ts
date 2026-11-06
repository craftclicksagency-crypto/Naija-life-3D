/**
 * The geographic viewer renders its sun shadow map only when something changes (the scene is
 * static). Two kinds of change:
 *  - markShadowsDirty(): render on the next frame (the shadow area moved, a layer was switched);
 *  - markShadowsDirtySoon(): near-detail cells appeared or left; coalesced to at most one shadow
 *    render per second, so a camera moving through the district does not re-render the shadow
 *    map for every cell (measured: ~7 renders/s during a street flight before this).
 */
let dirty = true;
let soon = false;
let last = -Infinity;
const SOON_INTERVAL_MS = 1000;
export function markShadowsDirty() { dirty = true; }
export function markShadowsDirtySoon() { soon = true; }
/** Returns true when the shadow map should be rendered this frame (and clears the request). */
export function takeShadowsDirty(now = performance.now()) {
  if (dirty || (soon && now - last >= SOON_INTERVAL_MS)) {
    dirty = false;
    soon = false;
    last = now;
    return true;
  }
  return false;
}
