import { readFileSync } from 'node:fs';
import { Vector3 } from 'three';
import { AutoDriver, AUTO_DRIVE_DEFAULTS } from '../../client/src/gameplay/autoDrive.ts';
import { stepCar } from '../../client/src/gameplay/carPhysics.ts';
import { PhysicsWorld } from '../../client/src/engine/physics/collision.ts';
import { fleetSpec } from '../../client/src/world/vehicles/fleetSpecs.ts';
import { fromAbuja, toAbuja, estateStreetLine } from '../../client/src/world/link/abujaNetwork.ts';
import { abujaToEstate, abujaYawToEstate, onLinkRoad } from '../../client/src/world/link/abujaLink.ts';
import { worldToStreet, SECTION, leftRoadEdge } from '../../client/src/world/streetlife/layout.ts';
import { makeLayerTest } from '../../client/src/world/wuse2/geo/streetFurniture.ts';
import { expansions, taxiArea, network, roads } from './taxiRouting.mjs';
import { routeBetween } from '../../client/src/world/wuse2/geo/routing.ts';
import { groupSignals, controllingHead, aspectAt, mustStop } from '../../client/src/gameplay/trafficSignals.ts';

const read = path => JSON.parse(readFileSync(new URL('../../client/src/world/'+path,import.meta.url),'utf8'));
const model = fleetSpec(read('vehicles/fleetManifest.json').w201_1982);
export const spec = {...model.driving,...model.collision,wheelBase:model.wheelBase};
const baseLayer = makeLayerTest(read('wuse2/geo/wuse2-roads.json').layers);
const extras=expansions.map(t=>makeLayerTest(t.layers));
const layer=(k,x,z)=>baseLayer(k,x,z) || extras.some(test=>test(k,x,z));
const world = new PhysicsWorld();
const sources = [...roads.flatMap(r=>r.xz ?? []),...estateStreetLine()];
const dt = 1/60;
export const signals=['wuse-2',...expansions.map(t=>t.id)].flatMap(id=>{
  const file=new URL('../../client/public/geo/features/'+id+'.json',import.meta.url);
  const {features}=JSON.parse(readFileSync(file,'utf8'));
  return groupSignals(features.filter(f=>f.kind==='signals' && f.road));
});
const distance = (a,b) => Math.hypot(a[0]-b[0],a[1]-b[1]);
world.worldBounds = {minX:-10000,maxX:10000,minZ:-10000,maxZ:10000};
for (const b of [...read('wuse2/geo/wuse2-benchmark.json').buildings,...expansions.flatMap(t=>t.buildings)])
  world.addPolygon('b'+b.osmId,b.footprint,-1000,1000,'Building');

export function road(x,z) {
  if (layer('asphalt',x,z) || layer('markings',x,z) || onLinkRoad(x,z)) return true;
  const {s,u} = worldToStreet(...abujaToEstate(x,z));
  return s > -40 && s < 146 && u >= leftRoadEdge(s)-0.3 && u <= SECTION.road[1]+0.3;
}
export const free = (x,z,r=spec.width/2) => world.isSpaceFree(x,0,z,r,1.4);
const env = {
  drivable:(x,z)=>road(x,z) || ['edgeKerb','gutter','drain','stoneKerb','sidewalk'].some(k=>layer(k,x,z)),
  resolve(p,r) {
    const v = new Vector3(p.x,0,p.z);
    const hit = world.resolveObstacleCollision(v,r,1.4).collided;
    p.x=v.x; p.z=v.z;
    return hit;
  }
};

// Pick a real upstream road vertex. Split a single directed lane at the
// pickup so departing never requires snapping to a different lane or heading.
export function planTaxi(origin,destination) {
  const start = toAbuja(origin.area,origin.x,origin.z);
  const end = [destination.x,destination.z];
  let best;
  const candidates = sources.filter(p=>distance(p,start)>=25 && distance(p,start)<=120)
    .sort((a,b)=>distance(a,start)-distance(b,start)).slice(0,64);
  for (const p of candidates) {
    const route = network.route(...p,...end,'drive');
    if (!route) continue;
    const lane = network.lanePath(route);
    if (lane.length<3 || distance(lane.at(-1),end)>35 || !road(...lane[0]) || !free(...lane[0])) continue;
    for (let i=1;i<lane.length;i++) {
      const [x,z]=lane[i-1], dx=lane[i][0]-x, dz=lane[i][1]-z;
      const t=Math.min(1,Math.max(0,((start[0]-x)*dx+(start[1]-z)*dz)/(dx*dx+dz*dz)));
      const q=[x+t*dx,z+t*dz], gap=distance(q,start);
      if (!(gap < (best?.gap ?? 20)) || distance(lane[0],q)<15 || distance(q,end)<20 ||
          !road(...q) || !free(...q)) continue;
      const approach=lane.slice(0,i), trip=lane.slice(i);
      if (distance(approach.at(-1),q)>0.01) approach.push(q);
      if (distance(trip[0],q)>0.01) trip.unshift(q);
      best={gap,approach,trip};
    }
    if (best?.gap<2) break;
  }
  if (!best) throw new Error('no_pickup_route');
  const [[x,z],[bx,bz]]=best.approach;
  return {...best,car:{x,z,yaw:Math.atan2(bx-x,bz-z),speed:0,steer:0}};
}

export function accessPose(car,exit=false,occupied=()=>false) {
  if (Math.abs(car.speed)>0.05 || !road(car.x,car.z)) throw new Error('not_stopped');
  const [side,forward] = exit ? model.exits.find(e=>e.id==='passenger_rear').local :
    model.access.find(e=>e.seat==='rear_right').local.filter((_,i)=>i!==1);
  const c=Math.cos(car.yaw),s=Math.sin(car.yaw);
  const X=car.x+c*side+s*forward,Z=car.z-s*side+c*forward;
  const area=taxiArea(X,Z);
  if (!area || !free(X,Z,0.4) || occupied(X,Z)) throw new Error('blocked_door');
  const [x,z]=fromAbuja(area,X,Z);
  return {area,x,z,yaw:area==='abuja-estate'?abujaYawToEstate(car.yaw):car.yaw};
}

// Deterministic, bounded steps. Only the server scheduler supplies elapsed ticks.
export function simulate(path,car,progress,ticks,occupied=()=>false,clock=0,stepTraffic) {
  if (!Number.isInteger(ticks) || ticks<1 || ticks>120 ||
      ![car.x,car.z,car.speed,car.yaw,car.steer,progress.s].every(Number.isFinite) ||
      Math.abs(car.speed)>spec.maxSpeed || !road(car.x,car.z)) throw new Error('invalid_motion');
  const driver=new AutoDriver(path,spec,{...AUTO_DRIVE_DEFAULTS,cruise:7.5,passAfter:Infinity});
  driver.s=progress.s;
  if (driver.s<0 || driver.s>driver.length || distance(driver.at(driver.s).p,[car.x,car.z])>5)
    throw new Error('invalid_progress');
  let cause=progress.cause, obstruction=progress.obstruction, hold, time=clock;
  function clear(x,z) {
    const hit=occupied(x,z);
    if (hit) {
      cause='traffic';
      obstruction={x,z,kind:hit.kind ?? 'vehicle',speed:hit.speed ?? 0};
      if (['signal','junction','bus_stop','pickup'].includes(hit.stop)) hold=hit.stop;
      else if (hit.speed>0.5) hold='moving';
      return false;
    }
    if (!free(x,z)) { cause='static_obstacle'; return false; }
    return true;
  }
  const sensors={onRoad:road,isFree:clear,stopLine:(...args)=>signalLine(time,...args)};

  let idle=progress.idle ?? 0, anchor=progress.anchor ?? progress.s, held=progress.held ?? 0;
  for (let i=0;i<ticks;i++) {
    hold=undefined;
    time=clock+i*dt;
    if (stepTraffic && i%3===0) stepTraffic(time);
    const prior={...car};
    const input=driver.update(car,dt,sensors);
    const result=stepCar(car,input,dt,spec,env);
    const axle=(spec.length-spec.width)/2;
    const dx=Math.sin(car.yaw)*axle,dz=Math.cos(car.yaw)*axle;
    if (result.collided || !road(car.x,car.z) || !clear(car.x,car.z) ||
        !clear(car.x+dx,car.z+dz) || !clear(car.x-dx,car.z-dz)) {
      if (result.collided) cause='collision';
      else if (!road(car.x,car.z)) cause='road_boundary';
      Object.assign(car,prior,{speed:0});
    }
    if (!Number.isFinite(car.speed) || Math.abs(car.speed)>spec.maxSpeed ||
        Math.hypot(car.x-prior.x,car.z-prior.z)>spec.maxSpeed*dt+0.001)
      throw new Error('invalid_motion');
    if (driver.activity==='signal') hold='signal';
    if (driver.s-anchor>0.5) {idle=0;held=0;anchor=driver.s;cause=undefined;obstruction=undefined;}
    else if (hold || Math.abs(car.speed)>0.2) idle=0;
    else idle++;
    if (hold) held++;
    if (driver.status==='arrived' && Math.abs(car.speed)<0.05 && distance(path.at(-1),[car.x,car.z])<3)
      return {s:driver.s,anchor,idle,arrived:true};
    if (idle>=480 || driver.status==='off-route')
      return {s:driver.s,anchor,idle,obstruction,blocked:{reason:driver.status==='driving'?'no_progress':driver.status,
        speed:car.speed,station:driver.s,
        cause:cause ?? 'unknown',x:car.x,z:car.z,seconds:idle*dt}};
  }
  return {s:driver.s,anchor,idle,cause,obstruction,hold,held};
}

// Server world data only. Conservative inflated envelopes include the W201
// half-width. The sensor never mutates a vehicle record.
export function trafficSensor(vehicles) {
  const boxes=vehicles.map(v=>{
    const [x,z]=v.frame==='abuja'?[v.x,v.z]:toAbuja(v.district ?? v.districtId,v.x,v.z);
    return {x,z,r:Math.hypot(v.length ?? 6,v.width ?? 2.5)/2+spec.width/2,vehicle:v};
  });
  return (x,z)=>boxes.find(b=>Math.hypot(x-b.x,z-b.z)<=b.r)?.vehicle;
}

export function spawnClear(car,occupied) {
  const axle=(spec.length-spec.width)/2;
  return [-axle,0,axle].every(d=>{
    const x=car.x+Math.sin(car.yaw)*d,z=car.z+Math.cos(car.yaw)*d;
    return free(x,z) && !occupied(x,z);
  });
}

// A bus may be dwelling at the preferred start for ten seconds. Choose a
// different *initial* station on that same directed lane, never move an
// already spawned taxi, skip a parked blocker or change the quoted trip.
export function clearBusSpawn(plan, parked, bus) {
  if (!spawnClear(plan.car,parked)) throw new Error('blocked_spawn');
  if (!bus || spawnClear(plan.car,bus)) return plan;
  const lane = plan.approach;
  for (let i=1; i<lane.length-1; i++) {
    const [x,z] = lane[i], [nx,nz] = lane[i+1];
    const offset = distance(lane[0],lane[i]);
    if (offset > 35) break;
    if (offset < 22 || distance(lane[i],lane.at(-1)) < 25 || !road(x,z)) continue;
    const car = {...plan.car,x,z,yaw:Math.atan2(nx-x,nz-z)};
    if (spawnClear(car,(a,b)=>parked(a,b) || bus(a,b)))
      return {...plan,car,approach:lane.slice(i)};
  }
  throw new Error('blocked_spawn');
}

export function alternative(car,path,occupied) {
  if (Math.abs(car.speed)>0.2 || occupied(car.x,car.z)) return null;
  // Mask obstructed edges without changing graph IDs, directions or lane offsets.
  const blocked=new Set();
  for (const edge of network.graph.edges) {
    for(let i=1;i<edge.points.length;i++){
      const a=edge.points[i-1],b=edge.points[i],n=Math.ceil(distance(a,b));
      if (distance(a,[car.x,car.z])>n+70) continue;
      for(let k=0;k<=n;k++){
        const t=k/(n||1);
        if(occupied(a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t)){blocked.add(edge.id);break;}
      }
      if(blocked.has(edge.id)) break;
    }
  }
  if (!blocked.size) return null;
  const graph={nodes:network.graph.nodes.map(n=>({...n,edges:n.edges.filter(i=>!blocked.has(i))})),
    edges:network.graph.edges.map(e=>blocked.has(e.id)?{...e,length:Infinity}:e)};
  const end=path.at(-1);
  const route=routeBetween(graph,car.x,car.z,...end,'drive',10,car.yaw);
  if(!route || route.edgeAt.some(i=>blocked.has(i))) return null;
  const lane=network.lanePath(route);
  if(lane.length<2 || distance(lane[0],[car.x,car.z])>2 || distance(lane.at(-1),end)>3) return null;
  // Do not snap to the proposed lane. Prove the turn from the real pose using
  // the same forward physics, footprint, and road tests as live movement.
  const probe={...car};
  let p={s:0};
  for(let i=0;i<180;i++){
    p=simulate(lane,probe,p,60,occupied);
    if(p.blocked) return null;
    if(p.arrived) return lane;
  }
  return null;
}

export function signalLine(time,front,heading,speed,range) {
  let line=null;
  for (const j of signals) {
    const h=controllingHead(j,...front,...heading,range);
    if (h && mustStop(aspectAt(j,h.head.road,time),h.d,speed)) line=Math.min(line ?? Infinity,h.d);
  }
  return line;
}
