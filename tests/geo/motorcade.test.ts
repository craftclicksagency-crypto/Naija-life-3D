import test from 'node:test';
import assert from 'node:assert/strict';
import { formation, fitsFormation, VIP_ORDER } from '../../apps/client/src/gameplay/motorcade.ts';
import { makeTrafficCar, stepTraffic, trafficPose } from '../../apps/client/src/gameplay/trafficCore.ts';

for (const vip of VIP_ORDER) {
  test(vip + ' has one passenger car, security and a moving, separated formation', () => {
    const group = formation(vip);
    assert.equal(group.length, vip === 'politician' ? 7 : 4);
    assert.equal(group.filter(m => m.passenger).length, 1);
    assert.ok(group[0].security);
    const lane: [number,number][] = [[0,0],[0,200],[80,280]];
    assert.ok(fitsFormation(lane, group, () => true));
    assert.ok(!fitsFormation(lane, group, (_, z) => z !== group[1].start));
    assert.ok(!fitsFormation([[0,0],[0,30]], group, () => true));
    const cars = group.map(m => {
      const car = makeTrafficCar('traffic_' + m.index, {length:4.5,width:1.8,wheelBase:2.7,maxSteer:.6},lane,[],m.index ? 8.4 : 7,4);
      car.s = m.start;
      return car;
    });
    const holders = new Map();
    for (let i=0;i<300;i++) {
      stepTraffic(cars,.05,{obstacles:[]},holders);
      for(let j=1;j<cars.length;j++) assert.ok(trafficPose(cars[j-1]).z - trafficPose(cars[j]).z > 4.5);
    }
    cars.forEach((c,i) => assert.ok(c.s > group[i].start + 50));
  });
}
