import test from 'node:test';
import assert from 'node:assert/strict';
import {trafficWorld} from '../../../apps/server/game/taxi/traffic.mjs';
import {simulate,spec,trafficSensor} from '../../../apps/server/game/taxi/motion.mjs';
import {network} from '../../../apps/server/game/taxi/routing.mjs';
import {makeTrafficCar,poseAt} from '../../../apps/client/src/gameplay/trafficCore.ts';

test('live private traffic: real lane queue, checkpoint replay, clearance and forward recovery',()=>{
  const m={ride_id:'test',car:{x:-1802,z:-1020,yaw:0,speed:0,steer:0},progress:{s:0}};
  for(let i=0;i<30 && !m.progress.ambient?.actors.length;i++)
    m.progress.ambient=trafficWorld(m).checkpoint();
  const [agent]=m.progress.ambient.actors;
  assert.ok(agent);
  const a=network.graph.nodes[agent.from],b=network.graph.nodes[agent.to];
  const lane=network.lanePath(network.route(a.x,a.z,b.x,b.z,'drive'));
  const path=makeTrafficCar(agent.id,spec,lane,[],8);
  // Isolated fixture: a stationary street car ahead of a server-generated
  // leader, with the taxi immediately behind. No synthetic obstruction API.
  agent.s=12;
  const at=s=>{
    const {x,z,hx,hz}=poseAt(path,s);
    return {x,z,yaw:Math.atan2(hx,hz)};
  };
  Object.assign(m.car,at(5));
  m.progress.s=5;
  m.vehicles=[{...at(18),district:'wuse-2',id:'street-wuse-1'}];
  function tick(state,i) {
    const world=trafficWorld(state,false);
    const parked=trafficSensor(state.vehicles);
    const progress=simulate(lane,state.car,state.progress,60,
      (x,z)=>parked(x,z)||world.sensor(x,z),i,world.step);
    state.progress={...progress,ambient:world.checkpoint()};
  }
  for(let i=0;i<15 && !m.progress.blocked;i++) tick(m,i);
  assert.equal(m.progress.blocked.cause,'traffic');
  assert.equal(m.progress.obstruction.kind,agent.id);
  const station=m.progress.s;
  const saved=JSON.stringify(m);
  const restarts=[JSON.parse(saved),JSON.parse(saved)];
  for(const state of restarts) {
    state.vehicles=[];
    // The worker starts a controlled retry from the same station and fleet.
    state.progress={s:station,ambient:state.progress.ambient};
    for(let i=0;i<5;i++) tick(state,20+i);
    assert.ok(state.progress.s>station+2);
    assert.ok(state.progress.ambient.actors[0].s>agent.s+2);
  }
  assert.deepEqual(restarts[0],restarts[1]);
  assert.equal(JSON.stringify(m),saved);
  m.progress.ambient.version='incompatible';
  assert.throws(()=>trafficWorld(m),/traffic_network_changed/);
});
