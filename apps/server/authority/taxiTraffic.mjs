import {createHash} from 'node:crypto';
import {network,roads} from './taxiRouting.mjs';
import {spec,road,free,signalLine} from './taxiMotion.mjs';
import {makeTrafficCar,routeJunctions,stepTraffic,trafficPose} from '../../client/src/gameplay/trafficCore.ts';
import {finishedLane} from '../../client/src/gameplay/trafficLifecycle.ts';
import {toAbuja} from '../../client/src/world/link/abujaNetwork.ts';
import {estateYawToAbuja,gateCoord} from '../../client/src/world/link/abujaLink.ts';
import {estateBusAt,estateBusSensor} from './taxiBus.mjs';

// Only immutable route geometry is shared. World actors live in the ride's
// revisioned checkpoint; a losing worker discards its entire candidate tick.
const {nodes,edges}=network.graph;
const version=createHash('sha256').update(JSON.stringify([roads,edges])).digest('hex').slice(0,16);
const through=e=>e.widthM>=4.5 && !['service','footway','path','pedestrian','track','steps','cycleway','living_street'].includes(e.highway);
const starts=nodes.filter(n=>n.edges.some(i=>through(edges[i])) && road(n.x,n.z));
const cache=new Map();
function routeFor(from,to) {
  const key=from+':'+to;
  if (cache.has(key)) return cache.get(key);
  const a=nodes[from],b=nodes[to];
  const r=network.route(a.x,a.z,b.x,b.z,'drive');
  let geometry=null;
  if (r && r.length>=120 && r.length<=900 && r.edgeAt.every(i=>through(edges[i]))) {
    const lane=network.lanePath(r);
    const c=makeTrafficCar('',spec,lane,routeJunctions(network.graph,r,lane),8);
    if (c.path.every(([x,z])=>road(x,z) && free(x,z))) geometry=c;
  }
  if(cache.size>=256) cache.delete(cache.keys().next().value);
  cache.set(key,geometry);
  return geometry;
}
const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
// Separating axes for two oriented vehicle footprints. Circumscribed
// circles alone would strand opposing traffic in adjacent legal lanes.
function overlap(a,b) {
  const dx=a.x-b.x,dz=a.z-b.z;
  if(Math.hypot(dx,dz)>Math.hypot(a.length,a.width)/2+Math.hypot(b.length,b.width)/2+0.1) return false;
  const co=Math.abs(Math.cos(a.yaw-b.yaw)),si=Math.abs(Math.sin(a.yaw-b.yaw));
  for(const [p,q] of [[a,b],[b,a]]) {
    const c=Math.cos(p.yaw),s=Math.sin(p.yaw);
    if(Math.abs(dx*s+dz*c)>(p.length+co*q.length+si*q.width)/2+0.1 ||
       Math.abs(dx*c-dz*s)>(p.width+co*q.width+si*q.length)/2+0.1) return false;
  }
  return true;
}
const box=c=>({...trafficPose(c),id:c.id,length:spec.length,width:spec.width,speed:c.v});
function clear(p,others) {
  return !others.some(o=>overlap(p,o));
}

// Estate streets can overlap Wuse II in XZ. Work backwards from the trusted
// end district, counting only actual gate crossings *ahead* of the taxi.
// This also handles a rerouted leg beginning in the other district.
export function onEstateLeg(path,station,endArea) {
  let estate=endArea==='abuja-estate', s=0;
  let prev=gateCoord(...path[0]);
  for(let i=1;i<path.length;i++) {
    const next=gateCoord(...path[i]);
    const length=Math.hypot(path[i][0]-path[i-1][0],path[i][1]-path[i-1][1]);
    if(prev!==null && next!==null && (prev>0)!==(next>0)
        && s+length*prev/(prev-next)>station) estate=!estate;
    prev=next;
    s+=length;
  }
  return estate;
}

export function trafficWorld(m,spawn=true,busTime) {
  const prior=m.progress.ambient;
  if (prior && prior.version!==version) throw new Error('traffic_network_changed');
  let cursor=prior?.cursor ?? createHash('sha256').update(m.ride_id).digest().readUInt32BE();
  const taxi={...m.car,id:'taxi',length:spec.length,width:spec.width};
  const obstacles=[taxi,...(m.vehicles??[]).map(v=>{
    const [x,z]=toAbuja(v.district,v.x,v.z);
    return {...v,x,z,yaw:v.district==='abuja-estate'?estateYawToAbuja(v.yaw):v.yaw,
      length:6,width:2.5,speed:0};
  })];
  // A supplied host world owns its own service vehicles. Otherwise sample
  // the same immutable B1 pose for the taxi and all private traffic.
  const busIndex=obstacles.length;
  let busSensor;
  function sampleBus(time) {
    obstacles[busIndex]=estateBusAt(time);
    busSensor=estateBusSensor(time,spec.width/2);
  }
  if(busTime!==undefined) sampleBus(busTime);
  const cars=[],holders=new Map();
  function add(state) {
    const base=routeFor(state.from,state.to);
    if(!base) throw new Error('traffic_route_missing');
    const c={...base,...state,holds:new Set(state.holds)};
    cars.push(c);
    for(const id of c.holds) {
      if(!holders.has(id)) holders.set(id,new Set());
      holders.get(id).add(c);
    }
  }
  for(const a of prior?.actors??[]) add(a);
  // Bounded, offscreen, through-road spawns using the approved W201.
  // Never create a blocker at a reported point or use player-supplied IDs.
  if(spawn && cars.length<4 && starts.length) {
    const near=starts.filter(n=>distance(n,taxi)>=155 && distance(n,taxi)<=225);
    for(let i=0;i<4 && near.length;i++) {
      const a=near[cursor%near.length];
      cursor=(Math.imul(cursor,1664525)+1013904223)>>>0;
      const b=starts[cursor%starts.length];
      if(distance(a,b)<120 || distance(a,b)>700) continue;
      const base=routeFor(a.id,b.id);
      if(!base) continue;
      const p=trafficPose(base);
      if([...obstacles,...cars.map(box)].some(o=>distance(o,p)<14)) continue;
      add({id:'traffic_'+cursor,from:a.id,to:b.id});
      break;
    }
  }
  let poses=cars.map(box);
  function step(time) {
    if(busSensor) sampleBus(time);
    if(!cars.length) return;
    Object.assign(taxi,m.car);
    const before=cars.map(c=>c.s);
    stepTraffic(cars,0.05,{obstacles,stopLine:(c,p,h,r)=>signalLine(time,p,h,c.v,r)},holders);
    // Reject movement into a stationary or crossing footprint. The old and
    // already accepted poses remain occupied until their own turn.
    cars.forEach((c,i)=>{
      const p=box(c);
      if(!clear(p,obstacles) || !clear(p,poses.filter((_,j)=>i!==j))) {
        c.s=before[i]; c.v=0; c.reason='obstacle';
      }
      poses[i]=box(c);
    });
  }
  function sensor(x,z) {
    const bus=busSensor?.(x,z);
    if(bus) return bus;
    const i=poses.findIndex(p=>{
      const dx=x-p.x,dz=z-p.z;
      if(Math.abs(dx)>spec.length || Math.abs(dz)>spec.length) return false;
      const c=Math.cos(p.yaw),s=Math.sin(p.yaw);
      return Math.hypot(Math.max(0,Math.abs(dx*s+dz*c)-p.length/2),
        Math.max(0,Math.abs(dx*c-dz*s)-p.width/2))<=spec.width/2;
    });
    if(i<0) return;
    const c=cars[i];
    return {kind:c.id,speed:c.v,stop:c.reason==='signal'?'signal':c.reason==='yield'?'junction':undefined};
  }
  function checkpoint() {
    const actors=cars.filter((c,i)=>!finishedLane(c) && distance(poses[i],m.car)<=380)
      .map(({id,from,to,s,v,reason,stoppedFor,holds})=>({id,from,to,s,v,reason,stoppedFor,holds:[...holds]}));
    return {version,cursor,actors};
  }
  return {step,sensor,checkpoint};
}
