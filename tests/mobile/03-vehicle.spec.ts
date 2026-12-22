import { expect, test, type Page } from '@playwright/test';
import { TouchDriver, auditLayout, centre, enterWorld, hooks, player, snap, walkRoute } from './helpers';

/**
 * Checklist 4–7:
 * 1. Verify legacy withdrawn vehicle placements (`p11`) remain absent.
 * 2. Purchase/spawn an active approved fleet vehicle (`w201_1982` — 1982 Mercedes-Benz 190E W201),
 *    walk to its driver door with the touch joystick, tap Enter / Exit, prove a burst of taps
 *    causes one transition within the lock window, verify driving HUD / controls inside and walking
 *    controls after, and verify Pause → Reset spawn / Leave World work while seated.
 */
const ROUTE_TO_P11: [number, number][] = [[20, -7.4], [24, -5], [24, 7.6], [28.6, 7.8], [28.1, 11.4]];
const LEGACY_ENTER = 'interact-vehicle_enter_p11_driver_door';
const LOCK_MS = 600; // vehicleOccupancy TRANSITION_LOCK_MS
type Transitions = { enters: number; exits: number; times: number[] };
const transitions = (page: Page) => hooks<Transitions>(page, 'vehicleTransitions');

/** Walking controls on foot (`joystick`, `sprint-toggle`, `camera-zone`). */
async function expectWalkingControls(page: Page, visible: boolean) {
  for (const id of ['joystick', 'sprint-toggle']) {
    if (visible) await expect(page.getByTestId(id), `${id} visible`).toBeVisible();
    else await expect(page.getByTestId(id), `${id} hidden`).toHaveCount(0);
  }
  await expect(page.getByTestId('camera-zone'), 'camera drag area stays available').toBeVisible();
}

/** Wheel, pedals, speedometer and horn while seated in the driver's seat of an approved fleet car. */
async function expectDrivingControls(page: Page, active: boolean) {
  for (const id of ['driving-hud', 'horn-button']) {
    if (active) await expect(page.getByTestId(id), `${id} visible while driving`).toBeVisible();
    else await expect(page.getByTestId(id), `${id} hidden on foot`).toHaveCount(0);
  }
  for (const id of ['steering-wheel', 'gas-pedal', 'brake-pedal']) {
    if (active) await expect(page.getByTestId(id), `${id} visible while driving`).toBeVisible();
    else await expect(page.getByTestId(id), `${id} hidden on foot`).toHaveCount(0);
  }
  await expect(page.getByTestId('joystick'), 'the walking stick is there on foot only').toHaveCount(active ? 0 : 1);
  await expect(page.getByTestId('camera-zone'), 'camera drag area stays available').toBeVisible();
}

/**
 * Purchase an approved `w201_1982` via the dealership and park it at a deterministic kerbside
 * position near the Abuja Estate spawn (`s = 14, u = -3.4, yaw = π`) so its driver door faces the left sidewalk.
 */
async function spawnApprovedW201(page: Page): Promise<{ carId: string; enterId: string; exitId: string; door: { s: number; u: number } }> {
  await page.evaluate(async () => {
    const w = window as unknown as {
      __abujaNet?: { load: () => Promise<unknown> };
      __traffic?: { setEnabled: (v: boolean) => void };
    };
    w.__traffic?.setEnabled(false);
    await w.__abujaNet?.load();
  });
  const pos = await hooks<{ x: number; z: number }>(page, 'worldPoint', 14, -3.4);
  // Not on top of the estate bus: it drives through here, and physics would push the two apart once the player sits in.
  // Before buying: the new car appears in the bus's lane, and the bus would wait behind it.
  await page.waitForFunction(({ x, z }) => {
    const bus = (window as unknown as { __naijaTest: { vehicleAccess: (id: string) => { x: number; z: number }[] } }).__naijaTest.vehicleAccess('estate_public_bus');
    return bus.length > 0 && bus.every((a) => Math.hypot(a.x - x, a.z - z) > 20);
  }, pos, { timeout: 120_000 });
  await hooks(page, 'setup.grantMoney', 150_000);
  const carId = await page.evaluate(() => {
    const d = (window as unknown as {
      __dealership: { buy: (typeId: string, pid: string) => { ok: boolean; vehicle?: { id: string }; message?: string }; newPurchaseId: () => string };
    }).__dealership;
    const res = d.buy('w201_1982', d.newPurchaseId());
    if (!res.ok || !res.vehicle) throw new Error(`Failed to buy w201_1982: ${res.message ?? 'unknown'}`);
    return res.vehicle.id;
  });
  await hooks(page, 'setup.placeCar', carId, pos.x, pos.z, Math.PI);
  const access = await hooks<{ id: string; s: number; u: number }[]>(page, 'vehicleAccess', carId);
  const door = access.find((a) => a.id === 'driver_door') ?? access[0];
  return {
    carId,
    enterId: `interact-fleet_enter_${carId}`,
    exitId: `interact-fleet_exit_${carId}`,
    door,
  };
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

const vehiclesAvailable = (page: Page) => hooks<boolean>(page, 'vehiclesAvailable');

test('withdrawn vehicles: walking to the old p11 parking place by touch, there is no car to enter', async ({ page, browserName }, testInfo) => {
  await enterWorld(page);
  expect(await vehiclesAvailable(page), 'the game agrees legacy static vehicles are withdrawn').toBe(false);
  const touch = await TouchDriver.create(page, browserName);
  await walkRoute(page, touch, ROUTE_TO_P11, 0.5);
  await page.waitForTimeout(800);
  await expect(page.getByTestId(LEGACY_ENTER), 'no Enter car button at the old door').toHaveCount(0);
  await expect(page.locator('[data-testid^="interact-vehicle_"]'), 'no legacy static vehicle interaction anywhere').toHaveCount(0);
  expect((await player(page)).inVehicle, 'on foot').toBeNull();
  expect((await hooks<{ occupied: unknown }>(page, 'occupancy')).occupied, 'nothing occupied').toBeNull();
  await expectWalkingControls(page, true);
  expect(await auditLayout(page), 'HUD at the old parking place').toEqual([]);
  await snap(page, testInfo, 'old-p11-place');
});

test.describe('Approved fleet Mercedes W201 (w201_1982) enter / exit', () => {
  test('walk there by touch, burst taps enter and exit once, controls update and return', async ({ page, browserName }, testInfo) => {
    await enterWorld(page);
    const { carId, enterId, exitId, door } = await spawnApprovedW201(page);
    const touch = await TouchDriver.create(page, browserName);
    testInfo.annotations.push({ type: 'touch', description: touch.mode });
    await walkRoute(page, touch, [[14.1, -6.5], [door.s, door.u]], 0.55);
    const enter = page.getByTestId(enterId);
    await expect(enter).toBeVisible();
    await snap(page, testInfo, 'at-w201-door');
    expect(await auditLayout(page), 'HUD at the car door').toEqual([]);

    const at = await centre(enter);
    const t1 = await tapBurstChecked(page, touch, at.x, at.y, 3, 'enter burst', testInfo);
    // State matches the transitions counted (no lost or phantom transitions).
    expect((await player(page)).inVehicle, 'state matches transitions').toBe(t1.enters > t1.exits ? carId : null);
    if (!(await player(page)).inVehicle) await page.getByTestId(enterId).tap(); // taps were spaced beyond the lock
    await expect.poll(async () => (await player(page)).inVehicle).toBe(carId);
    await expectDrivingControls(page, true);
    await expect(page.getByTestId(exitId)).toBeVisible();
    await snap(page, testInfo, 'inside-w201');
    expect(await auditLayout(page), 'HUD inside the car').toEqual([]);

    const ex = await centre(page.getByTestId(exitId));
    const t2 = await tapBurstChecked(page, touch, ex.x, ex.y, 3, 'exit burst', testInfo);
    expect((await player(page)).inVehicle, 'state matches transitions').toBe(t2.enters > t2.exits ? carId : null);
    if ((await player(page)).inVehicle) await page.getByTestId(exitId).tap();
    await expect.poll(async () => (await player(page)).inVehicle).toBeNull();
    await expectDrivingControls(page, false);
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

  test('steering wheel and pedals drive the car: gas and wheel together, brake, reverse, arrows', async ({ page, browserName }, testInfo) => {
    test.skip(browserName !== 'chromium', 'real multi-touch (pointer events) needs CDP');
    await enterWorld(page);
    const { carId, enterId, door } = await spawnApprovedW201(page);
    const touch = await TouchDriver.create(page, browserName);
    await hooks(page, 'setup.placePlayerAt', door.s, door.u - 0.2);
    await page.getByTestId(enterId).tap();
    await expect.poll(async () => (await player(page)).inVehicle).toBe(carId);
    type Car = { speed: number; steer: number };
    const car = () => page.evaluate((id) => {
      const c = (window as unknown as { __driving: { sims: Map<string, { car: Car }> } }).__driving.sims.get(id)?.car;
      return { speed: c?.speed ?? 0, steer: c?.steer ?? 0 };
    }, carId);
    await page.waitForTimeout(1500); // boarding
    expect(Math.abs((await car()).speed), 'the car waits').toBeLessThan(0.05);

    const gas = await centre(page.getByTestId('gas-pedal')), brake = await centre(page.getByTestId('brake-pedal'));
    const wheel = await centre(page.getByTestId('steering-wheel'));
    await touch.start(1, gas.x, gas.y);
    await expect.poll(async () => (await car()).speed, { message: 'gas pedal accelerates', intervals: [50] }).toBeGreaterThan(1);
    // a second finger turns the wheel 60 degrees to the right from its top, gas still held
    await touch.start(2, wheel.x, wheel.y - 45);
    for (let a = 10; a <= 60; a += 10) await touch.move(2, wheel.x + 45 * Math.sin((a * Math.PI) / 180), wheel.y - 45 * Math.cos((a * Math.PI) / 180));
    await expect.poll(async () => (await car()).steer, { message: 'wheel steers right', intervals: [50] }).toBeGreaterThan(0.1);
    await snap(page, testInfo, 'wheel-and-gas');
    await touch.end(2);
    await expect.poll(async () => Math.abs((await car()).steer), { message: 'the wheel centres when let go' }).toBeLessThan(0.03);
    await touch.end(1);

    await touch.start(3, brake.x, brake.y);
    await expect.poll(async () => (await car()).speed, { message: 'brake, then reverse', intervals: [50] }).toBeLessThan(-0.5);
    await expect(page.getByTestId('driving-gear')).toHaveText('R');
    expect(Number(await page.getByTestId('driving-speed').innerText()), 'speed on the dial').toBeGreaterThan(0);
    await touch.end(3);
    await expect.poll(async () => Math.abs((await car()).speed), { message: 'rolls to rest' }).toBeLessThan(0.05);

    await page.getByTestId('steering-mode').tap();
    await expect(page.getByTestId('steering-wheel')).toHaveCount(0);
    expect(await auditLayout(page), 'HUD with arrows').toEqual([]);
    await snap(page, testInfo, 'arrows');
    const left = await centre(page.getByTestId('steer-left'));
    await touch.start(4, left.x, left.y);
    await expect.poll(async () => (await car()).steer, { message: 'left arrow steers left' }).toBeLessThan(-0.2);
    await touch.end(4);
    await expect.poll(async () => Math.abs((await car()).steer)).toBeLessThan(0.03);
  });

  test('Pause → Reset spawn and Leave World while seated', async ({ page, browserName }, testInfo) => {
    testInfo.annotations.push({ type: 'setup', description: 'SETUP ONLY: player placed beside the w201_1982 driver door (setup.placePlayerAt); walking to the car is covered by the previous test' });
    await enterWorld(page);
    const { carId, enterId, door } = await spawnApprovedW201(page);
    const touch = await TouchDriver.create(page, browserName);
    const sitIn = async () => {
      await hooks(page, 'setup.placePlayerAt', door.s, door.u - 0.2);
      await expect(page.getByTestId(enterId)).toBeVisible();
      await page.getByTestId(enterId).tap();
      await expect.poll(async () => (await player(page)).inVehicle).toBe(carId);
      await expectDrivingControls(page, true);
    };

    // Reset spawn from inside the car.
    await sitIn();
    await page.getByRole('button', { name: 'Pause menu' }).tap();
    // Audit the menu itself: HUD controls under its backdrop are covered, not overlapping.
    expect(await auditLayout(page, '.pause-backdrop'), 'pause menu inside the car').toEqual([]);
    await page.getByRole('button', { name: /Reset spawn/ }).tap();
    await expect.poll(async () => (await player(page)).inVehicle).toBeNull();
    await expect(page.getByRole('button', { name: /Resume/ })).toBeHidden();
    await expectDrivingControls(page, false);
    await expectWalkingControls(page, true);
    const p = await player(page);
    expect(Math.abs(p.s - 3.5), 'back at spawn').toBeLessThan(1.5);
    expect((await hooks<{ occupied: unknown }>(page, 'occupancy')).occupied).toBeNull();

    // Leave World from inside the car, then come back: on foot, controls present.
    await sitIn();
    await page.getByRole('button', { name: 'Pause menu' }).tap();
    await page.getByRole('button', { name: /Leave World/ }).tap();
    await page.getByRole('button', { name: /^Leave World$/ }).tap();
    // Leave World returns to the title menu; the saved game is offered as Continue.
    const cont = page.getByRole('button', { name: 'Continue', exact: true });
    await expect(cont).toBeVisible();
    expect((await hooks<{ occupied: unknown }>(page, 'occupancy')).occupied, 'occupancy cleared on Leave World').toBeNull();
    // Continue the same save in the same page session: nothing is reloaded, so stale vehicle state would show.
    await cont.tap();
    await page.waitForFunction(() => (window as unknown as { __naijaTest?: { ready: () => boolean } }).__naijaTest?.ready(), null, { timeout: 60_000 });
    await expect(page.getByTestId('joystick')).toBeVisible();
    expect((await hooks<{ occupied: unknown }>(page, 'occupancy')).occupied, 'occupancy still clear after Continue').toBeNull();
    expect((await player(page)).inVehicle).toBeNull();
    await expectDrivingControls(page, false);
    await expectWalkingControls(page, true);
    void touch;
  });
});
