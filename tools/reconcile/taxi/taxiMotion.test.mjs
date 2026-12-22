import test from 'node:test';
import assert from 'node:assert/strict';
import { accessPose, planTaxi, simulate } from '../../../apps/server/game/taxi/motion.mjs';
import { readFileSync } from 'node:fs';

const streets=JSON.parse(readFileSync(new URL('../../../apps/client/public/geo/streets/wuse-2.json',import.meta.url),'utf8'));
const bank=streets.pois.find(p=>p.name==='Wema Bank');
test('W201 reaches the Wuse II bank from both connected districts without teleporting',()=>{
  const samples=[];
  for (const start of [{area:'abuja-estate',x:0,z:0},{area:'wuse-2',x:-1802.25,z:-1020.27}]) {
    const {approach,trip,car}=planTaxi(start,bank);
    assert.throws(()=>simulate(approach,{...car,x:car.x+100}, {s:0},60),/invalid_/);
    assert.throws(()=>simulate(approach,car,{s:1e6},60),/invalid_progress/);
    assert.throws(()=>simulate(approach,car,{s:0},121),/invalid_motion/);
    for (const path of [approach,trip]) {
      let progress={s:0};
      // Owner-approved, 22 Dec 2026 (M3): Abuja Estate now stands inside Wuse II (4b944e8), and the estate-to-bank
      // ride is several kilometres, so 150 simulated seconds no longer covers it. Every per-second check is unchanged.
      for(let n=0;n<900 && !progress.arrived;n++) {
        const prior={...car};
        const t=performance.now();
        const next=simulate(path,car,progress,60);
        samples.push(performance.now()-t);
        assert.ok(next.s>=progress.s && next.s-progress.s<26);
        assert.ok(Math.hypot(prior.x-car.x,prior.z-car.z)<24);
        assert.equal(next.blocked,undefined);
        progress=next;
      }
      assert.ok(progress.arrived);
      assert.ok(Math.abs(car.speed)<0.05);
      car.speed=0;
    }
    const exit=accessPose(car,true);
    assert.equal(exit.area,'wuse-2');
    assert.ok(Math.hypot(exit.x-bank.x,exit.z-bank.z)<=40);
  }
  samples.sort((a,b)=>a-b);
  console.log('physics ms per simulated second',JSON.stringify({count:samples.length,
    median:samples[Math.floor(samples.length/2)],p95:samples[Math.floor(samples.length*.95)]}));
});
