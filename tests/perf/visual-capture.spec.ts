import { advanceCreator, startCharacterCreation, startIn } from '../character-creation';
import { expect, test } from '@playwright/test';

/**
 * DIAGNOSTIC: captures reference screenshots of the current game for the visual-quality
 * review (spawn view, character close-up, parked cars, shop interior, reference camera).
 * Dev build (uses dev hooks to place the player). Output: test-results/visual/*.png.
 */
test('visual capture', async ({ page }, testInfo) => {
  test.setTimeout(400_000);
  const dir = `test-results/visual/${testInfo.project.name}`;
  await page.goto('/');
  await startCharacterCreation(page);
  await advanceCreator(page);
  await page.screenshot({ path: `${dir}/0-character-creation.png` });
  await page.getByRole('button', { name: /Continue to Enter World/ }).click();
  await startIn(page, 'abuja-estate');
  const enterBtn = page.getByRole('button', { name: /Enter World/ });
  await expect(enterBtn).toBeEnabled({ timeout: 120_000 });
  await enterBtn.click();
  await expect(page.getByRole('button', { name: 'Pause menu' })).toBeVisible({ timeout: 120_000 });
  await page.waitForTimeout(8000);
  await page.screenshot({ path: `${dir}/1-spawn.png` });

  // Character close-up: zoom the camera in with the wheel.
  const box = (await page.locator('canvas').boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  for (let i = 0; i < 8; i++) await page.mouse.wheel(0, -400);
  await page.waitForTimeout(1500);
  await page.screenshot({ path: `${dir}/2-character-close.png` });
  for (let i = 0; i < 8; i++) await page.mouse.wheel(0, 400);

  // Beside the parked Mercedes p11, looking along the street.
  const a = await page.evaluate(() => (window as any).__naijaTest.vehicleAccess('p11')[0]);
  await page.evaluate(([s, u]) => (window as any).__naijaTest.setup.placePlayerAt(s, u + 2.5, 0), [a.s, a.u]);
  await page.waitForTimeout(6000);
  await page.screenshot({ path: `${dir}/3-parked-cars.png` });

  // Inside Mama Chidi's shop.
  await page.evaluate(() => (window as any).__naijaTest.setup.placePlayerAt(-25.5, -14.0, 0));
  await page.waitForTimeout(4000);
  await page.screenshot({ path: `${dir}/4-shop-interior.png` });

  // Reference camera (V): the view matched to the Wuse 2 reference photo.
  await page.evaluate(() => (window as any).__naijaTest.setup.placePlayerAt(3.5, 0, 0));
  await page.waitForTimeout(2000);
  await page.keyboard.press('v');
  await page.waitForTimeout(3000);
  await page.screenshot({ path: `${dir}/5-reference-view.png` });
});
