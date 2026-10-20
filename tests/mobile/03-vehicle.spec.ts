import { expect, test, type Page } from '@playwright/test';
import { TouchDriver, auditLayout, centre, enterWorld, hooks, player, snap, walkRoute } from './helpers';

/**
 * Checklist 4–7: walk to the Mercedes W201 (p11) with the touch joystick, tap Enter / Exit,
 * prove a burst of taps causes one transition, walking controls hide inside and return
 * after, and Pause → Reset spawn / Leave World work while seated.
 */
const ROUTE_TO_P11: [number, number][] = [[20, -7.4], [24, -5], [24, 7.6], [28.6, 7.8], [28.1, 11.4]];
const ENTER = 'interact-vehicle_enter_p11_driver_door';
const EXIT = 'interact-vehicle_exit_p11';
const LOCK_MS = 600; // vehicleOccupancy TRANSITION_LOCK_MS
type Transitions = { enters: number; exits: number; times: number[] };
const transitions = (page: Page) => hooks<Transitions>(page, 'vehicleTransitions');

/** Walking controls hide inside the car; the camera drag area stays (orbit works in the car). */
async function expectWalkingControls(page: Page, visible: boolean) {
  for (const id of ['joystick', 'sprint-toggle']) {
    if (visible) await expect(page.getByTestId(id), `${id} visible`).toBeVisible();
    else await expect(page.getByTestId(id), `${id} hidden`).toHaveCount(0);
  }
  await expect(page.getByTestId('camera-zone'), 'camera drag area stays available').toBeVisible();
}

/**
 * Taps a point `count` times with browser-level touch and checks the transition lock against
 * the real timing: no two enter/exit transitions closer than the lock, and if every tap fell
 * inside the lock window, exactly one transition. (On a slow machine each CDP touch takes
 * hundreds of ms, so "rapid" taps may be spaced beyond the lock; that is then legitimate.)
 */
async function tapBurstChecked(page: Page, touch: TouchDriver, x: number, y: number, count: number, label: string, testInfo: { annotations: { type: string; description: string }[] }) {
  const before = await transitions(page);
  await page.evaluate(() => {
    const w = window as unknown as { __tapTimes: number[]; __tapRec?: boolean };
    w.__tapTimes = [];
    if (!w.__tapRec) {
      document.addEventListener('touchend', (e) => w.__tapTimes.push(e.timeStamp), true);
      w.__tapRec = true;
    }
  });
  await touch.tapBurst(x, y, count);
  await page.waitForTimeout(LOCK_MS * 2);
  const taps = await page.evaluate(() => (window as unknown as { __tapTimes: number[] }).__tapTimes);
  const after = await transitions(page);
  const times = after.times.slice(before.times.length);
  const gaps = times.slice(1).map((t, i) => t - times[i]);
  const tapSpan = taps.length ? taps[taps.length - 1] - taps[0] : 0;
  testInfo.annotations.push({ type: 'tap-burst', description: `${label}: ${taps.length} taps over ${Math.round(tapSpan)} ms → ${times.length} transition(s), gaps ${gaps.map(Math.round).join(', ') || '—'} ms` });
  expect(taps.length, `${label}: all taps delivered`).toBe(count);
  expect(times.length, `${label}: at least one transition`).toBeGreaterThan(0);
  for (const g of gaps) expect(g, `${label}: transitions respect the ${LOCK_MS} ms lock`).toBeGreaterThanOrEqual(LOCK_MS - 5);
  if (tapSpan < LOCK_MS) expect(times.length, `${label}: taps within the lock → one transition`).toBe(1);
  return after;
}

test.describe('Mercedes p11 enter / exit', () => {
  test('walk there by touch, burst taps enter and exit once, controls hide and return', async ({ page, browserName }, testInfo) => {
    await enterWorld(page);
    const touch = await TouchDriver.create(page, browserName);
    testInfo.annotations.push({ type: 'touch', description: touch.mode });
    await walkRoute(page, touch, ROUTE_TO_P11, 0.5);
    const enter = page.getByTestId(ENTER);
    await expect(enter).toBeVisible();
    await snap(page, testInfo, 'at-p11-door');
    expect(await auditLayout(page), 'HUD at the car door').toEqual([]);

    const at = await centre(enter);
    const t1 = await tapBurstChecked(page, touch, at.x, at.y, 3, 'enter burst', testInfo);
    // State matches the transitions counted (no lost or phantom transitions).
    expect((await player(page)).inVehicle, 'state matches transitions').toBe(t1.enters > t1.exits ? 'p11' : null);
    if (!(await player(page)).inVehicle) await page.getByTestId(ENTER).tap(); // taps were spaced beyond the lock
    await expect.poll(async () => (await player(page)).inVehicle).toBe('p11');
    await expectWalkingControls(page, false);
    await expect(page.getByTestId(EXIT)).toBeVisible();
    await snap(page, testInfo, 'inside-p11');
    expect(await auditLayout(page), 'HUD inside the car').toEqual([]);

    const ex = await centre(page.getByTestId(EXIT));
    const t2 = await tapBurstChecked(page, touch, ex.x, ex.y, 3, 'exit burst', testInfo);
    expect((await player(page)).inVehicle, 'state matches transitions').toBe(t2.enters > t2.exits ? 'p11' : null);
    if ((await player(page)).inVehicle) await page.getByTestId(EXIT).tap();
    await expect.poll(async () => (await player(page)).inVehicle).toBeNull();
    await expectWalkingControls(page, true);
    await snap(page, testInfo, 'after-exit');

    // Walking works again after exiting.
    const p0 = await player(page);
    const joy = await centre(page.getByTestId('joystick'));
    await touch.start(1, joy.x, joy.y);
    for (let i = 0; i < 12; i++) {
      await touch.move(1, joy.x, joy.y - 46);
      await page.waitForTimeout(100);
    }
    await touch.end(1);
    const p1 = await player(page);
    expect(Math.hypot(p1.x - p0.x, p1.z - p0.z), 'walks after exiting').toBeGreaterThan(0.5);
  });

  test('Pause → Reset spawn and Leave World while seated', async ({ page, browserName }, testInfo) => {
    testInfo.annotations.push({ type: 'setup', description: 'SETUP ONLY: player placed beside the p11 driver door (setup.placePlayerAt); walking to the car is covered by the previous test' });
    await enterWorld(page);
    const touch = await TouchDriver.create(page, browserName);
    const sitIn = async () => {
      const a = (await hooks<{ id: string; s: number; u: number }[]>(page, 'vehicleAccess', 'p11'))[0];
      await hooks(page, 'setup.placePlayerAt', a.s, a.u + 0.6);
      await expect(page.getByTestId(ENTER)).toBeVisible();
      await page.getByTestId(ENTER).tap();
      await expect.poll(async () => (await player(page)).inVehicle).toBe('p11');
      await expectWalkingControls(page, false);
    };

    // Reset spawn from inside the car.
    await sitIn();
    await page.getByRole('button', { name: 'Pause menu' }).tap();
    // Audit the menu itself: HUD controls under its backdrop are covered, not overlapping.
    expect(await auditLayout(page, '.pause-backdrop'), 'pause menu inside the car').toEqual([]);
    await page.getByRole('button', { name: /Reset spawn/ }).tap();
    await expect.poll(async () => (await player(page)).inVehicle).toBeNull();
    await expect(page.getByRole('button', { name: /Resume/ })).toBeHidden();
    await expectWalkingControls(page, true);
    const p = await player(page);
    expect(Math.abs(p.s - 3.5), 'back at spawn').toBeLessThan(1.5);
    expect((await hooks<{ occupied: unknown }>(page, 'occupancy')).occupied).toBeNull();

    // Leave World from inside the car, then come back: on foot, controls present.
    await sitIn();
    await page.getByRole('button', { name: 'Pause menu' }).tap();
    await page.getByRole('button', { name: /Leave World/ }).tap();
    await page.getByRole('button', { name: /^Leave World$/ }).tap();
    await expect(page.getByRole('button', { name: /Play Demo/ })).toBeVisible();
    expect((await hooks<{ occupied: unknown }>(page, 'occupancy')).occupied, 'occupancy cleared on Leave World').toBeNull();
    await enterWorld(page, { reload: false }); // same page session: no reload hides stale state
    expect((await player(page)).inVehicle).toBeNull();
    await expectWalkingControls(page, true);
    void touch;
  });
});
