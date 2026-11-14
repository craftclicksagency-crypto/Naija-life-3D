import { test } from 'node:test';
import assert from 'node:assert/strict';
import { autoWalk, AUTO_WALK_MAX_MS, AUTO_WALK_RUN_DIST, AUTO_WALK_STUCK_MS, planWalkAroundBox, type AutoWalkBox } from '../../apps/client/src/gameplay/autoWalk.ts';

const tick = () => new Promise((r) => setTimeout(r, 5));

test('auto walk: heads straight for the target, runs when far, walks when near', () => {
  autoWalk.start({ x: 30, z: 0 }, 1, () => undefined, () => undefined, 0);
  const far = autoWalk.step(0, 0, 10)!;
  assert.ok(Math.abs(far.x - 1) < 1e-9 && Math.abs(far.z) < 1e-9);
  assert.equal(far.run, true);
  const near = autoWalk.step(30 - AUTO_WALK_RUN_DIST + 1, 0, 20)!;
  assert.equal(near.run, false);
  autoWalk.cancel();
  assert.equal(autoWalk.step(0, 0, 30), null);
});

test('auto walk: arriving within reach calls arrive once, after the frame', async () => {
  let arrived = 0;
  autoWalk.start({ x: 5, z: 5 }, 1.5, () => { arrived++; }, () => assert.fail('no failure'), 0);
  assert.notEqual(autoWalk.step(0, 0, 100), null);
  assert.equal(autoWalk.step(4.2, 4.5, 200), null);
  assert.equal(arrived, 0, 'not inside the frame');
  await tick();
  assert.equal(arrived, 1);
  assert.equal(autoWalk.active(), false);
  assert.equal(autoWalk.step(4.2, 4.5, 300), null);
  await tick();
  assert.equal(arrived, 1, 'once');
});

test('auto walk: gives up when it stops getting closer (something in the way)', async () => {
  let why = '';
  autoWalk.start({ x: 20, z: 0 }, 1, () => assert.fail('never arrives'), (w) => { why = w; }, 0);
  autoWalk.step(0, 0, 0);
  for (let t = 100; t <= AUTO_WALK_STUCK_MS; t += 100) assert.notEqual(autoWalk.step(3, 0, t), null); // got 3 m closer, then stuck there
  assert.notEqual(autoWalk.step(3.1, 0, AUTO_WALK_STUCK_MS + 50), null, 'still within the stuck time since the last progress');
  assert.equal(autoWalk.step(3.1, 0, 100 + AUTO_WALK_STUCK_MS + 1), null);
  await tick();
  assert.equal(why, 'stuck');
});

test('auto walk: gives up after the time limit even while creeping closer; a pause does not count', async () => {
  let why = '';
  autoWalk.start({ x: 1000, z: 0 }, 1, () => assert.fail('never arrives'), (w) => { why = w; }, 0);
  let x = 0, t = 0;
  autoWalk.hold(5000); // paused for 5 s at the start
  for (; t <= AUTO_WALK_MAX_MS + 5000; t += 1000) { x += 1; assert.notEqual(autoWalk.step(x, 0, t), null, `walking at ${t}`); }
  assert.equal(autoWalk.step(x + 1, 0, t + 1000), null);
  await tick();
  assert.equal(why, 'timeout');
});

test('walkAndBoard / autoWalk: routes around the taxi body from opposite side, front bumper, and rear trunk', async () => {
  // W201 taxi centred at (10, 20) facing yaw = 0.6 rad; target is rear_left door in world coordinates
  const box: AutoWalkBox = { x: 10, z: 20, yaw: 0.6, length: 4.42, width: 1.68 };
  const c = Math.cos(box.yaw), s = Math.sin(box.yaw);
  const toWorld = (lx: number, lz: number) => ({ x: box.x + c * lx + s * lz, z: box.z - s * lx + c * lz });
  const toLocal = (wx: number, wz: number) => {
    const dx = wx - box.x, dz = wz - box.z;
    return { lx: c * dx - s * dz, lz: s * dx + c * dz };
  };
  const rearLeftDoor = toWorld(1.29, -0.88);
  const starts = [
    { name: 'opposite side (right flank)', pos: toWorld(-2.2, 0.2) },
    { name: 'in front of hood', pos: toWorld(-0.2, 3.8) },
    { name: 'behind trunk', pos: toWorld(0.1, -3.8) },
  ];

  for (const st of starts) {
    const wps = planWalkAroundBox(st.pos, rearLeftDoor, box);
    assert.ok(wps.length >= 2, `${st.name}: generates intermediate corner waypoint(s)`);
    let arrived = false;
    autoWalk.start(rearLeftDoor, 1.2, () => { arrived = true; }, (w) => assert.fail(`${st.name} failed with ${w}`), 0, { avoidBox: box });
    let px = st.pos.x, pz = st.pos.z, t = 0;
    const dt = 50, speed = 2.2;
    for (let stepIdx = 0; stepIdx < 400; stepIdx++) {
      t += dt;
      const dir = autoWalk.step(px, pz, t);
      if (!dir) break;
      px += dir.x * speed * (dt / 1000);
      pz += dir.z * speed * (dt / 1000);
      const loc = toLocal(px, pz);
      const insideCar = Math.abs(loc.lx) < box.width / 2 - 0.05 && Math.abs(loc.lz) < box.length / 2 - 0.05;
      assert.equal(insideCar, false, `${st.name}: never walks through taxi body at (${loc.lx.toFixed(2)}, ${loc.lz.toFixed(2)})`);
    }
    await tick();
    assert.equal(arrived, true, `${st.name}: arrives at rear passenger door`);
    assert.ok(Math.hypot(px - rearLeftDoor.x, pz - rearLeftDoor.z) <= 1.25, `${st.name}: within door reach`);
  }
});
