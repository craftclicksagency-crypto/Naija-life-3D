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
const transitions = (page: Page) => hooks<{ enters: number; exits: number }>(page, 'vehicleTransitions');

async function expectWalkingControls(page: Page, visible: boolean) {
  for (const id of ['joystick', 'sprint-toggle', 'camera-zone']) {
    if (visible) await expect(page.getByTestId(id), `${id} visible`).toBeVisible();
    else await expect(page.getByTestId(id), `${id} hidden`).toHaveCount(0);
  }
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

    const before = await transitions(page);
    const at = await centre(enter);
    await touch.tapBurst(at.x, at.y, 3);
    await expect.poll(async () => (await player(page)).inVehicle).toBe('p11');
    await page.waitForTimeout(1200); // past the 600 ms lock: a late tap would have exited
    expect((await player(page)).inVehicle, 'still seated after the burst').toBe('p11');
    expect((await transitions(page)).enters - before.enters, 'one entry for three taps').toBe(1);
    expect((await transitions(page)).exits - before.exits, 'no exit from the burst').toBe(0);
    await expectWalkingControls(page, false);
    await expect(page.getByTestId(EXIT)).toBeVisible();
    await snap(page, testInfo, 'inside-p11');
    expect(await auditLayout(page), 'HUD inside the car').toEqual([]);

    const ex = await centre(page.getByTestId(EXIT));
    await touch.tapBurst(ex.x, ex.y, 3);
    await expect.poll(async () => (await player(page)).inVehicle).toBeNull();
    await page.waitForTimeout(1200);
    expect((await player(page)).inVehicle, 'still outside after the burst').toBeNull();
    const after = await transitions(page);
    expect(after.exits - before.exits, 'one exit for three taps').toBe(1);
    expect(after.enters - before.enters, 'no re-entry from the burst').toBe(1);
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
    expect(await auditLayout(page), 'pause menu inside the car').toEqual([]);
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
