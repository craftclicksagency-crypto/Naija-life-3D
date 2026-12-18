import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

/**
 * Does a vehicle ever vanish while another level is loading? (F08.2-B.1.) The benchmark scene (the game's own FleetCar,
 * moving camera) with every vehicle file held back by DELAY ms, so each switch has to wait for its file. After every
 * rendered frame: the visible meshes of each vehicle. Once a vehicle has been visible it must never have none.
 * Not a timing test: machine load only makes it stricter. IDS=car_4k,... ; output EVIDENCE/lodload/<project>/<id>.json
 */
const EVIDENCE = process.env.EVIDENCE ?? path.join(__dirname, '../../.local/evidence/f082b2');
const DELAY = Number(process.env.DELAY ?? 1500);
for (const id of (process.env.IDS ?? 'car_4k,bike_city,city_jeep').split(','))
  test(`${id}: never blank while a level loads`, async ({ page }, info) => {
    test.setTimeout(300_000);
    await page.addInitScript(() => {
      const w = window as any, bus = new EventTarget(), cars: Record<string, any> = {};
      w.__THREE_DEVTOOLS__ = bus; // three announces every Scene and renderer here
      w.__blank = { frames: 0, cars };
      bus.addEventListener('observe', (e: any) => {
        const scene = e.detail;
        if (!scene?.isScene) return;
        scene.onAfterRender = () => {
          let any = false;
          scene.traverse((o: any) => {
            if (typeof o.name !== 'string' || !o.name.startsWith('fleet-car-')) return;
            any = true;
            let n = 0;
            o.traverseVisible((m: any) => { if (m.isMesh) n++; });
            for (let up = o.parent; up; up = up.parent) if (!up.visible) n = 0;
            const c = (cars[o.name] ??= { seen: 0, blankAfterSeen: 0, levels: [] });
            if (n) c.seen++; else if (c.seen) c.blankAfterSeen++;
            const l = o.userData.lod ?? null;
            if (n && c.levels.at(-1) !== l) c.levels.push(l);
          });
          if (any) w.__blank.frames++;
        };
      });
    });
    const held: string[] = [];
    await page.route(/collection\/.*\.glb/, async (r) => { held.push(r.request().url().split('/').pop()!); await new Promise((f) => setTimeout(f, DELAY)); await r.continue(); });
    await page.goto(`/?fleetPreview&bench=20&dur=20&ids=${id}`);
    await page.waitForFunction(() => !!(window as any).__benchResult, null, { timeout: 240_000 });
    const res = await page.evaluate(() => (window as any).__blank);
    const dir = path.join(EVIDENCE, 'lodload', info.project.name);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, `${id}.json`), JSON.stringify({ id, delayMs: DELAY, held, ...res }, null, 1));
    const cars = Object.values(res.cars) as { seen: number; blankAfterSeen: number; levels: unknown[] }[];
    const switches = cars.reduce((a, c) => a + c.levels.length - 1, 0), blanks = cars.reduce((a, c) => a + c.blankAfterSeen, 0);
    console.log(`${info.project.name} ${id}: frames ${res.frames}, cars ${cars.length}, level switches ${switches}, blank after first seen ${blanks}, files held: ${held.join(' ')}`);
    expect(cars.length).toBe(20);
    expect(cars.every((c) => c.seen > 0)).toBe(true);
    expect(switches).toBeGreaterThan(0);
    expect(blanks).toBe(0);
  });
