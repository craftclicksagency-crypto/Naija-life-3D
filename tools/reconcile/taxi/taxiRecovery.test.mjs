import test from 'node:test';
import assert from 'node:assert/strict';
import { makeTrafficCar,stepTraffic } from '../../../apps/client/src/gameplay/trafficCore.ts';
import { ambientAgent,finishedLane } from '../../../apps/server/game/taxi/lifecycle.mjs';
import { network,roads,taxiArea } from '../../../apps/server/game/taxi/routing.mjs';
import { accessPose,alternative,planTaxi,simulate,trafficSensor,signals } from '../../../apps/server/game/taxi/motion.mjs';

const origin={area:'wuse-2',x:-1802.25,z:-1020.27};
const spar={area:'wuse-2',x:-1729.54,z:-1295.53};
const plan=planTaxi(origin,spar);
const follow=(path,car,sensor)=>{
  let p={s:0};
  // Owner-approved, 22 Dec 2026 (M3): the estate-to-Spar trip is 3.75 km on the one-city map (525 s simulated), so
  // the 180 s bound became 900 s. The no-reverse and 24 m-per-second checks are unchanged.
  for(let i=1;i<=900;i++){
    const prev={...car};
    p=simulate(path,car,p,60,sensor);
    assert.ok(car.speed>=0 && Math.hypot(car.x-prev.x,car.z-prev.z)<=24);
    if(p.arrived || p.blocked) return {...p,seconds:i};
  }
  assert.fail('journey did not terminate');
};
test('B1 geography: estate pickup, Estate Link, verified Wuse II exit near Spar',()=>{
  const {car,approach,trip}=planTaxi({area:'abuja-estate',x:0,z:0},spar);
  assert.ok(follow(approach,car).arrived);
  assert.equal(accessPose(car).area,'abuja-estate');
  car.speed=0;
  const result=follow(trip,car);
  assert.ok(result.arrived);
  const exit=accessPose(car,true);
  assert.equal(exit.area,spar.area);
  assert.ok(Math.hypot(exit.x-spar.x,exit.z-spar.z)<=40);
  console.log('B1 headless seconds',result.seconds);
});

test('Spar corridor: bus nose reaches the end while its centre never meets the old retirement test',()=>{
  const lane=network.lanePath(network.route(origin.x,origin.z,spar.x,spar.z,'drive'));
  const bus=makeTrafficCar('traffic_1',{length:11,width:2.5,wheelBase:5,maxSteer:0.55},lane,[],8,5);
  const holders=new Map();
  for(let i=0;i<7200;i++) stepTraffic([bus],1/60,{obstacles:[]},holders);
  assert.ok(bus.cum.at(-1)-bus.s>5 && bus.stoppedFor>30);
  assert.ok(finishedLane(bus));
  for(const reason of ['signal','yield','leader','obstacle']) assert.ok(!finishedLane({...bus,reason}));
  assert.ok(ambientAgent(bus.id,'road',false));
  assert.ok(!ambientAgent(bus.id,'road',false,bus.id));
  for(const id of ['owned_1','rental_1','taxi','street-wuse-1']) assert.ok(!ambientAgent(id,'road',false));
});

test('service holds and moving queues stay intact; temporary queue clears normally',()=>{
  const queued={...plan.car};
  let wait={s:0};
  for(let second=0;second<6;second++) wait=simulate(plan.approach,queued,wait,60,()=>({kind:'car',speed:0}));
  assert.equal(wait.blocked,undefined);
  assert.ok(simulate(plan.approach,queued,wait,60).s>0);
  for (const obstacle of [{speed:2},...['bus_stop','junction','signal','pickup'].map(stop=>({stop}))]) {
    const car={...plan.car};
    let p={s:0};
    for(let i=0;i<12;i++) p=simulate(plan.approach,car,p,60,()=>obstacle);
    assert.equal(p.blocked,undefined);
    assert.equal(p.hold,obstacle.stop ?? 'moving');
    assert.equal(p.s,0);
    const next=simulate(plan.approach,car,p,60);
    assert.ok(next.s>0);
  }
});

test('stationary bus and queue stop a W201; a blocked alternative is rejected; clearing resumes forward motion',()=>{
  const car={...plan.car};
  const vehicles=[10,18,25].map((d,i)=>({district:'wuse-2',kind:i?'car':'bus',length:i?4:11,width:2.5,
    x:car.x+Math.sin(car.yaw)*d,z:car.z+Math.cos(car.yaw)*d}));
  const saved=structuredClone(vehicles);
  const sensor=trafficSensor(vehicles);
  const stopped=follow(plan.approach,car,sensor);
  assert.equal(stopped.blocked.cause,'traffic');
  assert.equal(stopped.obstruction.kind,'bus');
  assert.ok(stopped.blocked.seconds>=8 && !sensor(car.x,car.z));
  assert.equal(alternative(car,plan.approach,sensor),null);
  assert.ok(follow(plan.approach,car).arrived);
  assert.deepEqual(vehicles,saved);
});

test('directed alternative from actual pickup avoids the stationary queue and finishes at Spar',()=>{
  const car={...plan.car};
  assert.ok(follow(plan.approach,car).arrived);
  car.speed=0;
  const [x,z]=plan.trip[25];
  const queue=(a,b)=>Math.hypot(a-x,b-z)<4;
  const pose={...car};
  const lane=alternative(car,plan.trip,queue);
  assert.deepEqual(car,pose);
  assert.ok(lane && lane.length>2);
  const p=follow(lane,car,queue);
  assert.ok(p.arrived);
  assert.ok(Math.hypot(car.x-spar.x,car.z-spar.z)<40);
  console.log('detour seconds',p.seconds);
});

test('directed route from Spar into the approved eastern Wuse tile',()=>{
  const target=[-772.21,-1138.92];
  assert.equal(taxiArea(...target),'wuse-2');
  assert.ok(signals.some(j=>j.heads.some(h=>h.osmNode===10267921381)));
  const route=network.route(spar.x,spar.z,...target,'drive');
  assert.ok(route && Number.isFinite(route.length));
  const ids=new Set(roads.filter(r=>r.xz.some(([x,z])=>x===target[0] && z===target[1])).map(r=>r.osmId));
  assert.ok(route.edgeAt.some(i=>ids.has(network.graph.edges[i].osmId)));
  // Owner-approved, 22 Dec 2026 (M3): (-700,-1100) was 49 m east of the last approved tile (wuse2-e1); Wuse II now has
  // 37 tiles, so the same check uses the point 49 m east of the easternmost tile on that line (wuse2-sq4_0).
  assert.equal(taxiArea(1100,-1100),null);
});

test('Monrovia Street: an eastern tile blockage gets a driveable directed detour',()=>{
  const start=[-1162.0150168961152,-1237.3868481571976];
  const end=[-1217.2,-1135.54];
  const lane=network.lanePath(network.route(...start,...end,'drive'));
  const [[x,z],[nx,nz]]=lane;
  const [u,v]=lane.find(([a,b])=>Math.hypot(a-x,b-z)>32);
  const occupied=(a,b)=>Math.hypot(a-u,b-v)<4;
  const car={x,z,yaw:Math.atan2(nx-x,nz-z),speed:0,steer:0};
  const detour=alternative(car,lane,occupied);
  assert.ok(detour && !detour.some(p=>occupied(...p)));
  const completed=follow(detour,car,occupied);
  assert.ok(completed.arrived);
  assert.ok(Math.hypot(car.x-end[0],car.z-end[1])<6);
  console.log('eastern detour seconds',completed.seconds);
});
