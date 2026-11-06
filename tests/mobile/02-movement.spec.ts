import { expect, test } from '@playwright/test';
import { TouchDriver, centre, enterWorld, hooks, player } from './helpers';

/**
 * Checklist 2 and 3: joystick movement with a simultaneous camera drag, sprint, releasing
 * the joystick, and input clearing when a menu opens — all with touch on the real controls
 * (no InputManager writes, no teleport, live frames).
 */
test.describe('touch movement', () => {
  test('joystick + camera drag at the same time, release stops, sprint is faster', async ({ page, browserName }, testInfo) => {
    await enterWorld(page);
    const touch = await TouchDriver.create(page, browserName);
    testInfo.annotations.push({ type: 'touch', description: touch.mode });
    const joy = await centre(page.getByTestId('joystick'));
    const cam = page.getByTestId('camera-zone');
    const cb = await cam.boundingBox();
    // A free spot of the drag area: in landscape the minimap and route card float over part of it,
    // and a finger that lands on them operates them, not the camera. The 120 px drag path must be free too.
    const camStart = await page.evaluate(({ x, y, w, h }) => {
      const free = (px: number, py: number) => document.elementFromPoint(px, py)?.getAttribute('data-testid') === 'camera-zone';
      for (const fy of [0.5, 0.65, 0.8, 0.35]) for (const fx of [0.6, 0.75, 0.9, 0.45]) {
        const px = x + w * fx, py = y + h * fy;
        if ([0, 40, 80, 120].every((d) => free(px - d, py))) return { x: px, y: py };
      }
      return { x: x + w * 0.6, y: y + h * 0.5 };
    }, { x: cb!.x, y: cb!.y, w: cb!.width, h: cb!.height });

    // Two fingers: forward on the joystick, horizontal drag on the camera zone.
    const p0 = await player(page);
    const yaw0 = (await hooks<{ yaw: number }>(page, 'cameraBasis')).yaw;
    await touch.start(1, joy.x, joy.y);
    await touch.move(1, joy.x, joy.y - 46);
    await touch.start(2, camStart.x, camStart.y);
    for (let i = 1; i <= 20; i++) {
      await touch.move(2, camStart.x - i * 6, camStart.y);
      await touch.move(1, joy.x, joy.y - 46);
      await page.waitForTimeout(100);
    }
    await touch.end(2);
    const p1 = await player(page);
    const yaw1 = (await hooks<{ yaw: number }>(page, 'cameraBasis')).yaw;
    const moved = Math.hypot(p1.x - p0.x, p1.z - p0.z);
    const turned = Math.abs(Math.atan2(Math.sin(yaw1 - yaw0), Math.cos(yaw1 - yaw0)));
    testInfo.annotations.push({ type: 'two-finger', description: `moved ${moved.toFixed(2)} m, camera turned ${turned.toFixed(2)} rad` });
    expect(moved, 'walked while the camera was dragged').toBeGreaterThan(1.0);
    expect(turned, 'camera turned while walking').toBeGreaterThan(0.15);

    // Release: the character stops.
    await touch.end(1);
    await page.waitForTimeout(1000);
    const a = await player(page);
    await page.waitForTimeout(800);
    const b = await player(page);
    // Walking speed is ~1.5 m/s, so 0.8 s of held input would be ~1.2 m; allow a small settle.
    expect(Math.hypot(b.x - a.x, b.z - a.z), 'no drift after release').toBeLessThan(0.15);

    // Walk vs sprint speed with full joystick deflection, read from the character's live speed
    // (observation only). Distance walked near spawn was unreliable: planters and trees block
    // the character, which says nothing about the controls. Configured speeds: 1.55 and 2.6 m/s.
    const speed = async (dir: 1 | -1) => {
      await touch.start(3, joy.x, joy.y);
      await touch.move(3, joy.x, joy.y + dir * 46);
      await page.waitForTimeout(800); // accelerate
      const samples: number[] = [];
      const t0 = Date.now();
      while (Date.now() - t0 < 1500) {
        await touch.move(3, joy.x, joy.y + dir * 46);
        samples.push((await hooks<{ speed: number }>(page, 'motion')).speed);
        await page.waitForTimeout(100);
      }
      await touch.end(3);
      await page.waitForTimeout(600);
      samples.sort((a, b) => a - b);
      return samples[Math.floor(samples.length / 2)];
    };
    const walk = await speed(1);
    const sprintBtn = page.getByTestId('sprint-toggle');
    await sprintBtn.tap();
    await expect(sprintBtn).toHaveAttribute('aria-pressed', 'true');
    const sprint = await speed(-1);
    await sprintBtn.tap();
    await expect(sprintBtn).toHaveAttribute('aria-pressed', 'false');
    testInfo.annotations.push({ type: 'speeds', description: `walk ${walk.toFixed(2)} m/s, sprint ${sprint.toFixed(2)} m/s (median of live speed)` });
    expect(walk, 'walk speed unchanged (1.55 m/s)').toBeGreaterThan(1.55 * 0.9);
    expect(walk).toBeLessThan(1.55 * 1.1);
    expect(sprint, 'sprint speed unchanged (2.6 m/s)').toBeGreaterThan(2.6 * 0.9);
    expect(sprint).toBeLessThan(2.6 * 1.1);
  });

  test('opening a menu clears held joystick input', async ({ page, browserName }) => {
    await enterWorld(page);
    const touch = await TouchDriver.create(page, browserName);
    const joy = await centre(page.getByTestId('joystick'));
    const pause = await centre(page.getByRole('button', { name: 'Pause menu' }));

    await touch.start(1, joy.x, joy.y);
    await touch.move(1, joy.x, joy.y - 46);
    await page.waitForTimeout(600);
    // Second finger taps Pause while the first still holds the joystick.
    await touch.start(2, pause.x, pause.y);
    await touch.end(2);
    await expect(page.getByRole('button', { name: /Resume/ })).toBeVisible();
    const a = await player(page);
    for (let i = 0; i < 8; i++) {
      await touch.move(1, joy.x + (i % 2), joy.y - 46); // finger keeps pushing
      await page.waitForTimeout(100);
    }
    const b = await player(page);
    expect(Math.hypot(b.x - a.x, b.z - a.z), 'no movement while the menu is open').toBeLessThan(0.05);
    await touch.end(1);
    await page.getByRole('button', { name: /Resume/ }).tap();
    await expect(page.getByRole('button', { name: /Resume/ })).toBeHidden();
    const c = await player(page);
    await page.waitForTimeout(1000);
    const d = await player(page);
    expect(Math.hypot(d.x - c.x, d.z - c.z), 'no stale input after closing the menu').toBeLessThan(0.05);
  });
});
