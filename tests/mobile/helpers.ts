import { expect, type CDPSession, type Locator, type Page, type TestInfo } from '@playwright/test';
import { ensureTestAccount, startIn } from '../character-creation';

/**
 * Shared helpers for the mobile regression suite.
 *
 * Touch input:
 *  - Chromium: browser-level multi-touch via CDP Input.dispatchTouchEvent (real touch
 *    pipeline, several fingers at once).
 *  - WebKit: Playwright has no multi-touch API for WebKit, so drags use DOM TouchEvents
 *    dispatched at the same screen points (labelled "synthetic DOM touch" in results).
 *    Single taps use Playwright's locator.tap() in both browsers.
 *
 * Observation only goes through the dev hooks (window.__naijaTest); the one state-changing
 * helper (setup.placePlayerAt) is used solely for labelled test setup.
 */

export type TouchMode = 'cdp' | 'synthetic-dom';

export class TouchDriver {
  private cdp: CDPSession | null = null;
  private active = new Map<number, { x: number; y: number }>();
  constructor(private page: Page, public readonly mode: TouchMode) {}

  static async create(page: Page, browserName: string) {
    const d = new TouchDriver(page, browserName === 'chromium' ? 'cdp' : 'synthetic-dom');
    if (d.mode === 'cdp') d.cdp = await page.context().newCDPSession(page);
    return d;
  }

  private points() {
    return [...this.active.entries()].map(([id, p]) => ({ x: p.x, y: p.y, id, radiusX: 8, radiusY: 8, force: 1 }));
  }

  async start(id: number, x: number, y: number) {
    this.active.set(id, { x, y });
    if (this.cdp) await this.cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: this.points() });
    else await this.dom('touchstart', id, x, y);
  }
  async move(id: number, x: number, y: number) {
    this.active.set(id, { x, y });
    if (this.cdp) await this.cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: this.points() });
    else await this.dom('touchmove', id, x, y);
  }
  async end(id: number) {
    const p = this.active.get(id);
    this.active.delete(id);
    if (this.cdp) {
      // CDP touchEnd lists the fingers being lifted (verified: it fires touchend with
      // changedTouches = that finger and leaves the others down).
      if (p) await this.cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [{ x: p.x, y: p.y, id, radiusX: 8, radiusY: 8, force: 1 }] });
    } else if (p) await this.dom('touchend', id, p.x, p.y);
  }
  /** Quick taps at one point (e.g. an impatient double/triple tap), `gapMs` apart. */
  async tapBurst(x: number, y: number, count: number, gapMs = 70, finger = 20) {
    for (let i = 0; i < count; i++) {
      await this.start(finger + i, x, y);
      await this.end(finger + i);
      if (i < count - 1) await this.page.waitForTimeout(gapMs);
    }
  }
  async endAll() {
    for (const id of [...this.active.keys()]) await this.end(id);
  }

  /**
   * WebKit fallback: a TouchEvent on the element under the point (tracked per finger, with its last
   * position). Playwright's WebKit refuses `new Touch(...)` ("Illegal constructor") and its legacy
   * `document.createTouch` objects are rejected by the TouchEvent constructor, so there the event's touch
   * lists are set on the event itself as plain touch records (identifier, target, client/page/screen
   * coordinates), which is what the game's touch handlers read.
   */
  private async dom(type: string, id: number, x: number, y: number) {
    await this.page.evaluate(
      ({ type, id, x, y }) => {
        const w = window as unknown as { __touchTargets?: Map<number, { target: Element; x: number; y: number }> };
        w.__touchTargets ??= new Map();
        let f = w.__touchTargets.get(id);
        if (type === 'touchstart' || !f) {
          f = { target: document.elementFromPoint(x, y) ?? document.body, x, y };
          w.__touchTargets.set(id, f);
        }
        f.x = x; f.y = y;
        const target = f.target;
        const record = (k: number, t: Element, px: number, py: number) => ({ identifier: k, target: t, clientX: px, clientY: py, pageX: px, pageY: py, screenX: px, screenY: py, radiusX: 8, radiusY: 8, rotationAngle: 0, force: 1 });
        let native = true;
        try { new Touch({ identifier: 0, target }); } catch { native = false; }
        const make = (k: number, t: Element, px: number, py: number) => (native ? new Touch(record(k, t, px, py)) : record(k, t, px, py));
        const touch = make(id, target, x, y);
        const others = [...w.__touchTargets.entries()].filter(([k]) => k !== id).map(([k, o]) => make(k, o.target, o.x, o.y));
        const ended = type === 'touchend';
        const lists = { touches: ended ? others : [touch, ...others], targetTouches: ended ? [] : [touch], changedTouches: [touch] };
        let ev: TouchEvent;
        if (native) ev = new TouchEvent(type, { bubbles: true, cancelable: true, ...(lists as unknown as TouchEventInit) });
        else {
          ev = new TouchEvent(type, { bubbles: true, cancelable: true });
          const asList = (a: unknown[]) => Object.assign([...a], { item: (i: number) => a[i] ?? null });
          for (const [k, v] of Object.entries(lists)) Object.defineProperty(ev, k, { value: asList(v) });
        }
        target.dispatchEvent(ev);
        if (ended) w.__touchTargets.delete(id);
      },
      { type, id, x, y }
    );
  }
}

export async function hooks<T>(page: Page, fn: string, ...args: unknown[]): Promise<T> {
  return page.evaluate(
    ([fn, args]) => {
      const h = (window as unknown as { __naijaTest: Record<string, unknown> }).__naijaTest;
      const path = (fn as string).split('.');
      let target: unknown = h;
      for (const k of path.slice(0, -1)) target = (target as Record<string, unknown>)[k];
      return (target as Record<string, (...a: unknown[]) => unknown>)[path[path.length - 1]](...(args as unknown[]));
    },
    [fn, args] as const
  ) as Promise<T>;
}

export const player = (page: Page) => hooks<{ s: number; u: number; x: number; z: number; inVehicle: string | null }>(page, 'player');

/** Title screen → character creation → Enter World, through the visible UI. These tests play in Abuja Estate (test setup). */
export async function enterWorld(page: Page, opts: { reload?: boolean } = {}) {
  if (opts.reload !== false) await page.goto('/');
  await ensureTestAccount(page);
  const open = page.getByRole('button', { name: /^(Play|New game)$/ });
  await open.tap();
  const confirm = page.getByRole('button', { name: 'Start new game', exact: true });
  if (await confirm.isVisible()) await confirm.tap();
  for (let i = 0; i < 3; i++) await page.getByRole('button', { name: /^Next/ }).tap();
  const cont = page.getByRole('button', { name: /Continue to Enter World/ });
  await cont.scrollIntoViewIfNeeded();
  await cont.tap();
  await startIn(page, 'abuja-estate');
  const enter = page.getByRole('button', { name: /Enter World/ });
  await expect(enter).toBeEnabled({ timeout: 90_000 });
  await enter.tap();
  await page.waitForFunction(() => (window as unknown as { __naijaTest?: { ready: () => boolean } }).__naijaTest?.ready(), null, { timeout: 60_000 });
  await expect(page.getByTestId('joystick')).toBeVisible();
}

export async function centre(loc: Locator) {
  const b = await loc.boundingBox();
  if (!b) throw new Error('element has no box');
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
}

/** Holds the joystick at a deflection (dx, dy in -1..1; -dy = forward) using the real control. */
export async function holdJoystick(page: Page, touch: TouchDriver, dx: number, dy: number, ms: number, finger = 1) {
  const c = await centre(page.getByTestId('joystick'));
  await touch.start(finger, c.x, c.y);
  await touch.move(finger, c.x + dx * 46, c.y + dy * 46);
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    await page.waitForTimeout(100);
    await touch.move(finger, c.x + dx * 46, c.y + dy * 46);
  }
  await touch.end(finger);
}

/**
 * Walks to a street position by steering the on-screen joystick with touch (closed loop on
 * the player position read from the dev hooks). No teleport, no direct input writes.
 */
export async function walkTo(page: Page, touch: TouchDriver, s: number, u: number, opts: { tol?: number; timeoutMs?: number } = {}) {
  const tol = opts.tol ?? 0.45;
  const timeout = opts.timeoutMs ?? 90_000;
  const c = await centre(page.getByTestId('joystick'));
  const target = await hooks<{ x: number; z: number }>(page, 'worldPoint', s, u);
  const finger = 7;
  let started = false;
  const t0 = Date.now();
  let lastProgress = { t: Date.now(), d: Infinity };
  try {
    while (true) {
      const p = await player(page);
      const dx = target.x - p.x;
      const dz = target.z - p.z;
      const d = Math.hypot(dx, dz);
      if (d < tol) return { ok: true, ms: Date.now() - t0, at: p };
      if (Date.now() - t0 > timeout) return { ok: false, reason: 'timeout', ms: Date.now() - t0, at: p };
      if (d < lastProgress.d - 0.2) lastProgress = { t: Date.now(), d };
      else if (Date.now() - lastProgress.t > 12_000) {
        // what the player saw while the finger was still down: blocked (input but no speed) or no input at all
        const diag = await page.evaluate(() => { const h = (window as unknown as { __naijaTest: Record<string, () => unknown> }).__naijaTest; return { motion: h.motion(), input: h.inputState?.() }; }).catch(() => null);
        return { ok: false, reason: `no progress (blocked?) ${JSON.stringify(diag)}`, ms: Date.now() - t0, at: p };
      }
      const b = await hooks<{ fx: number; fz: number; rx: number; rz: number }>(page, 'cameraBasis');
      const fwd = (dx * b.fx + dz * b.fz) / d;
      const right = (dx * b.rx + dz * b.rz) / d;
      const k = Math.min(1, d / 1.2 + 0.35);
      const x = c.x + right * k * 46;
      const y = c.y - fwd * k * 46;
      if (!started) {
        await touch.start(finger, c.x, c.y);
        started = true;
      }
      await touch.move(finger, x, y);
      await page.waitForTimeout(60);
    }
  } finally {
    if (started) await touch.end(finger);
    await page.waitForTimeout(250);
  }
}

export async function walkRoute(page: Page, touch: TouchDriver, points: [number, number][], tol?: number) {
  for (const [s, u] of points) {
    const r = await walkTo(page, touch, s, u, { tol });
    if (!r.ok) throw new Error(`walk to (${s}, ${u}) failed: ${r.reason}; at s=${r.at.s.toFixed(2)} u=${r.at.u.toFixed(2)}`);
  }
}

/** Taps an interaction-dock button by interactable id (waits for it to appear). */
export async function tapInteract(page: Page, id: string) {
  const btn = page.getByTestId(`interact-${id}`);
  // evidence when the prompt does not appear: where the player is and what the dock shows instead
  if (!(await btn.isVisible().catch(() => false)) && !(await btn.waitFor({ state: 'visible', timeout: 15_000 }).then(() => true).catch(() => false))) {
    const at = await player(page).catch(() => null);
    const dock = await page.locator('[data-testid^="interact-"]').evaluateAll((els) => els.map((e) => e.getAttribute('data-testid'))).catch(() => []);
    console.log(`PROMPT-MISSING interact-${id} player=${JSON.stringify(at)} dock=${JSON.stringify(dock)}`);
  }
  await expect(btn).toBeVisible();
  await btn.tap();
}

export interface LayoutIssue {
  kind: 'h-overflow' | 'clipped' | 'small-target' | 'overlap';
  detail: string;
}

/**
 * Layout audit of visible interactive controls: horizontal overflow, controls cut off by
 * the viewport, touch targets under 44 px and overlapping controls. `scope` limits the
 * audit to a container (e.g. an open panel).
 */
export async function auditLayout(page: Page, scope = 'body'): Promise<LayoutIssue[]> {
  return page.evaluate((scope) => {
    const issues: { kind: string; detail: string }[] = [];
    const root = document.querySelector(scope) ?? document.body;
    if (document.documentElement.scrollWidth > window.innerWidth + 1) issues.push({ kind: 'h-overflow', detail: `scrollWidth ${document.documentElement.scrollWidth} > ${window.innerWidth}` });
    const name = (el: Element) => (el.getAttribute('aria-label') || el.getAttribute('data-testid') || (el as HTMLElement).innerText || el.tagName).trim().replace(/\s+/g, ' ').slice(0, 30);
    const visible = (el: Element) => {
      const r = el.getBoundingClientRect();
      if (r.width < 1 || r.height < 1) return false;
      // Browser's own visibility test: closed <details>, content-visibility, display/visibility.
      const cv = (el as Element & { checkVisibility?: (o?: object) => boolean }).checkVisibility;
      if (cv && !cv.call(el, { contentVisibilityAuto: true, opacityProperty: true, visibilityProperty: true })) return false;
      if (el.closest('details:not([open])') && !el.closest('summary')) return false;
      const cs = getComputedStyle(el);
      if (cs.visibility === 'hidden' || cs.display === 'none' || Number(cs.opacity) === 0) return false;
      for (let n: Element | null = el; n; n = n.parentElement) {
        const s = getComputedStyle(n);
        if (s.display === 'none' || s.visibility === 'hidden') return false;
      }
      return true;
    };
    // Controls inside scrollable lists or pagers are allowed to extend beyond the viewport (they scroll).
    const inScroller = (el: Element) => {
      for (let n = el.parentElement; n && n !== document.body; n = n.parentElement) {
        const s = getComputedStyle(n);
        if ((s.overflowY === 'auto' || s.overflowY === 'scroll') && n.scrollHeight > n.clientHeight + 1) return n;
        // a sideways pager (the phone's app pages): its other pages are reached by swiping, like a list by scrolling
        if ((s.overflowX === 'auto' || s.overflowX === 'scroll') && n.scrollWidth > n.clientWidth + 1) return n;
      }
      return null;
    };
    const controls = [...root.querySelectorAll('button, [role=button], a[href], input:not([type=hidden]), select, [data-testid=joystick]')].filter(visible);
    /**
     * The part of a control the user can see: its box clipped by every scrolling ancestor. Content
     * scrolled out of its own list is not on screen (it is reached by scrolling), so it cannot
     * overlap anything; a sticky bar inside the list still overlaps what it covers.
     */
    const shown = (el: Element) => {
      const b = el.getBoundingClientRect();
      let l = b.left, t = b.top, rr = b.right, bb = b.bottom;
      for (let n = el.parentElement; n && n !== document.body; n = n.parentElement) {
        const s = getComputedStyle(n);
        if (s.overflowY === 'auto' || s.overflowY === 'scroll' || s.overflowX === 'auto' || s.overflowX === 'scroll') {
          const c = n.getBoundingClientRect();
          l = Math.max(l, c.left); t = Math.max(t, c.top); rr = Math.min(rr, c.right); bb = Math.min(bb, c.bottom);
        }
      }
      return { left: l, top: t, right: rr, bottom: bb };
    };
    const rects = controls.map((el) => ({ el, r: el.getBoundingClientRect(), v: shown(el), scroller: inScroller(el) }));
    for (const { el, r, scroller } of rects) {
      const isCheckbox = el instanceof HTMLInputElement && (el.type === 'checkbox' || el.type === 'radio');
      // Checkboxes count by their label (the whole label is the touch target).
      const target = isCheckbox ? el.closest('label') ?? el : el;
      // Size of the touch target. A button just tapped may still be in its press animation
      // (:active scale(0.96), 0.14 s): that is feedback, not its size, so a pressed or animating
      // control is measured by its layout box; any lasting transform is measured as drawn.
      const pressing = target.matches(':active') || (target as HTMLElement & { getAnimations?: () => unknown[] }).getAnimations?.().length;
      const he = target as HTMLElement;
      const tr = pressing ? { width: he.offsetWidth, height: he.offsetHeight } : target.getBoundingClientRect();
      if (!scroller && (r.left < -1 || r.top < -1 || r.right > window.innerWidth + 1 || r.bottom > window.innerHeight + 1)) issues.push({ kind: 'clipped', detail: `${name(el)} [${Math.round(r.left)},${Math.round(r.top)},${Math.round(r.right)},${Math.round(r.bottom)}]` });
      if (tr.width < 43.5 || tr.height < 43.5) issues.push({ kind: 'small-target', detail: `${name(el)} ${Math.round(tr.width)}x${Math.round(tr.height)}` });
    }
    for (let i = 0; i < rects.length; i++)
      for (let j = i + 1; j < rects.length; j++) {
        const a = rects[i], b = rects[j];
        if (a.el.contains(b.el) || b.el.contains(a.el)) continue;
        const ox = Math.min(a.v.right, b.v.right) - Math.max(a.v.left, b.v.left);
        const oy = Math.min(a.v.bottom, b.v.bottom) - Math.max(a.v.top, b.v.top);
        if (ox > 2 && oy > 2) issues.push({ kind: 'overlap', detail: `${name(a.el)} × ${name(b.el)}` });
      }
    return issues;
  }, scope) as Promise<LayoutIssue[]>;
}

/** Attaches a screenshot to the test report (kept for passes too). */
export async function snap(page: Page, testInfo: TestInfo, name: string) {
  await testInfo.attach(name, { body: await page.screenshot(), contentType: 'image/png' });
}

/**
 * Rotates the phone (swaps viewport width/height) with whatever panel is open, audits the
 * panel in the new orientation, then rotates back and audits again. Returns issues per side.
 */
export async function rotateAndAudit(page: Page, testInfo: TestInfo, scope: string, label: string) {
  const v = page.viewportSize()!;
  const out: Record<string, LayoutIssue[]> = {};
  for (const [w, h, tag] of [[v.height, v.width, 'rotated'], [v.width, v.height, 'back']] as const) {
    await page.setViewportSize({ width: w, height: h });
    await page.waitForTimeout(600);
    await expect(page.locator(scope).first(), `${label} still open after rotating (${tag})`).toBeVisible();
    await snap(page, testInfo, `${label}-${tag}-${w}x${h}`);
    out[`${tag} ${w}x${h}`] = await auditLayout(page, scope);
  }
  return out;
}

/** Expected value for rotateAndAudit when there are no issues in either orientation. */
export const noIssues = (r: Record<string, LayoutIssue[]>) => Object.fromEntries(Object.keys(r).map((k) => [k, []]));

/** The open sheet/dialog (shop, restaurant, storage panels). */
export const SHEET = '.sheet-backdrop[role=dialog]';

export const sum = (r: Record<string, number>) => Object.values(r).reduce((a, b) => a + b, 0);
export const econ = (page: Page) =>
  hooks<{
    balance: number;
    inventory: Record<string, number>;
    basket: Record<string, number>;
    dineIn: { tableId: string; remaining: Record<string, number> }[];
    home: { lightsOn: boolean; storage: Record<string, number> };
  }>(page, 'economy');
