import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { busPose, busSteer, busTerminals, BUS_KEY, serviceStart, stepService, stops, terminalCentre, terminalHeight, terminalWidth } from '../../gameplay/busService';
import { externalMotion } from '../../gameplay/vehicleDriving';
import { vehicleOccupancy } from '../../gameplay/vehicleOccupancy';
import { createCharacterMotion, localPlayerMotion } from '../../engine/playerMotion';
import { physicsWorld } from '../../engine/physics/collision';
import { GltfCharacter } from '../../character/GltfCharacter';
import { streetPoint, streetYaw } from '../streetlife/layout';
import { dynamicPlacementList, registerDynamicPlacement, type VehiclePlacement } from './vehiclePlacements';
import { footprint } from './vehicleFootprint';
import { FleetCar } from './FleetCar';
import { fleetSpecOf } from './fleet';

const platforms = stops.map(stop => {
  const { s, yaw } = busPose(stop.distance);
  const dir = Math.abs(yaw) > Math.PI / 2 ? 1 : -1;
  const at = s + dir * 4;
  const curb = dir > 0 ? 3.2 : -6.9;
  const y = dir > 0 ? 0.18 : 0.2;
  return {
    ...stop, wait: streetPoint(at, curb, y), door: streetPoint(at, dir > 0 ? 1.55 : -4.28, 0.38),
    sign: streetPoint(at + dir * 1.6, curb, y), yaw: streetYaw(at) - dir * Math.PI / 2,
  };
});
const service = serviceStart();
let requested = false;
let lastPlatform = 0;
export function busSavePoint() {
  return vehicleOccupancy.get().occupied?.instanceId === BUS_KEY ? platforms[lastPlatform].wait : null;
}
function nearestStop() {
  return platforms.findIndex(q => q.wait.distanceToSquared(localPlayerMotion.position) < 25);
}

export function BusPanel() {
  const [, tick] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => tick(n => n + 1), 250);
    return () => clearInterval(timer);
  }, []);
  const occ = vehicleOccupancy.get().occupied;
  const aboard = occ?.instanceId === BUS_KEY;
  const index = aboard ? service.next : nearestStop();
  if (index < 0 || (occ && !aboard)) return null;
  const here = service.next === index && service.dwell > 0;
  const next = stops[(index + 1) % stops.length].name;
  function act() {
    if (vehicleOccupancy.get().occupied?.instanceId === BUS_KEY) {
      if (service.dwell > 0) vehicleOccupancy.exit();
      else requested = !requested;
    } else if (service.dwell > 1 && nearestStop() === service.next) {
      requested = false;
      vehicleOccupancy.board(BUS_KEY, 'front_passenger');
    }
    tick(n => n + 1);
  }
  return <div className="ui-interactive" data-testid="bus-panel" style={{position:'fixed',bottom:'calc(12px + var(--safe-bottom, 0px))',left:'50%',transform:'translateX(-50%)',zIndex:55,background:'#0b191df2',color:'white',padding:'8px 12px',borderRadius:16,textAlign:'center',fontSize:13,maxWidth:'46vw'}}>
    <strong style={{color:'#ffd76b'}}>B1 &middot; {aboard && !here ? 'Next stop' : 'Bus stop'} &middot; {stops[index].name}</strong>
    {aboard || here ? <button type="button" onClick={act} disabled={!aboard && service.dwell <= 1}
      style={{display:'block',width:'100%',marginTop:5,minHeight:44,border:0,borderRadius:12,padding:'5px 12px',fontWeight:700,background:'#52ebb0',color:'#071f16'}}>
      {aboard ? here ? 'Get off here' : requested ? 'Stop requested · Cancel' : 'Get off at next stop' : 'Ride free to ' + next + ' · ' + Math.ceil(service.dwell) + 's'}
    </button> : <div>Free ride to {next} &middot; Waiting for bus</div>}
  </div>;
}

function Stop({ index, plate }: { index: number; plate: THREE.Texture }) {
  const q = platforms[index];
  const motion = useMemo(() => createCharacterMotion(q.wait, q.yaw), [q]);
  const group = useRef<THREE.Group>(null);
  const boarded = useRef(false);
  useFrame(() => {
    if (!group.current) return;
    const elapsed = service.next === index && service.dwell > 0 ? 10 - service.dwell : 0;
    const t = Math.min(1, elapsed / 2.2);
    if (t >= 1) boarded.current = true;
    if (service.next !== index && localPlayerMotion.position.distanceToSquared(q.wait) > 30 ** 2) boarded.current = false;
    group.current.visible = !boarded.current && localPlayerMotion.position.distanceToSquared(q.wait) < 65 ** 2;
    motion.position.lerpVectors(q.wait, q.door, t);
    motion.rotationY = q.yaw;
    motion.animation = elapsed > 0 ? 'walk' : 'idle';
    const walking = elapsed > 0 && t < 1;
    motion.rotationY = walking ? Math.atan2(q.door.x - q.wait.x, q.door.z - q.wait.z) : q.yaw;
    motion.velocity.set(walking ? (q.door.x - q.wait.x) / 2.2 : 0, 0, walking ? (q.door.z - q.wait.z) / 2.2 : 0);
  });
  return <>
    <group position={q.sign} rotation-y={q.yaw}>
      <mesh position-y={1.15}><cylinderGeometry args={[0.04,0.04,2.3,8]} /><meshStandardMaterial color="#39454b" /></mesh>
      <mesh position-y={2.2}><boxGeometry args={[1.05,0.52,0.09]} /><meshStandardMaterial map={plate} /></mesh>
    </group>
    <group ref={group}>
      <GltfCharacter motion={motion} position={motion.position} rotationY={q.yaw} animation="idle" velocity={motion.velocity}
        gender={index % 2 ? 'male' : 'female'} assetId={(['woman_ankara','street_resident','amara','business_mogul'] as const)[index]}
        displayName="Passenger" isLocalPlayer={false} />
    </group>
  </>;
}

export function EstateBus({ paused }: { paused: boolean }) {
  const plate = useMemo(() => {
    const canvas=document.createElement('canvas');
    canvas.width=256; canvas.height=128;
    const ctx=canvas.getContext('2d')!;
    ctx.fillStyle='#ffcd32'; ctx.fillRect(0,0,256,128);
    ctx.fillStyle='#14292e'; ctx.font='bold 55px sans-serif'; ctx.fillText('B1 BUS',22,83);
    const t=new THREE.CanvasTexture(canvas); t.colorSpace=THREE.SRGBColorSpace; return t;
  }, []);
  const bus = useMemo<VehiclePlacement>(() => {
    const pose = busPose(serviceStart().distance);
    const p = streetPoint(pose.s, pose.u);
    return {key:BUS_KEY,type:'bus_city',kind:'road',location:'abuja-estate',s:0,u:0,yaw:0,
      world:{x:p.x,y:0,z:p.z,yaw:streetYaw(pose.s)+pose.yaw}, drivable:false};
  }, []);
  useEffect(() => {
    Object.assign(service, serviceStart());
    requested = false;
    const off = registerDynamicPlacement(bus);
    return () => { plate.dispose(); off(); externalMotion.delete(BUS_KEY); physicsWorld.removeDynamic('fleet_' + BUS_KEY); };
  }, [bus,plate]);
  useFrame((_, dt) => {
    if (paused) return;
    const w = bus.world!;
    const occ = vehicleOccupancy.get().occupied;
    const dx = Math.sin(w.yaw), dz = Math.cos(w.yaw);
    function ahead(x: number, z: number, length: number, width: number, yaw: number) {
      const along = (x-w.x)*dx + (z-w.z)*dz;
      const across = Math.abs((x-w.x)*dz - (z-w.z)*dx);
      const relative = yaw - w.yaw;
      const halfLength = (Math.abs(Math.cos(relative))*length + Math.abs(Math.sin(relative))*width) / 2;
      const halfWidth = (Math.abs(Math.sin(relative))*length + Math.abs(Math.cos(relative))*width) / 2;
      return along > 0 && along < 5.7 + halfLength + service.speed * .65 && across < 1.38 + halfWidth;
    }
    const me = localPlayerMotion.position;
    const blocked = (!occ && ahead(me.x,me.z,.65,.65,w.yaw)) || dynamicPlacementList().some(p => {
      if (p === bus || p.location !== bus.location || !p.world) return false;
      const spec = fleetSpecOf(p.type);
      return spec && ahead(p.world.x, p.world.z, spec.size.length, spec.size.width, p.world.yaw);
    });
    stepService(service, Math.min(dt,0.125), blocked);
    const pose = busPose(service.distance);
    const pos = streetPoint(pose.s,pose.u);
    w.x = pos.x; w.y = terminalHeight(pose.s); w.z = pos.z; w.yaw = streetYaw(pose.s) + pose.yaw;
    const size = fleetSpecOf(bus.type)!;
    const maxSteer = size.driving.maxSteer;
    const steer = THREE.MathUtils.clamp(busSteer(service.distance, size.wheelBase), -maxSteer, maxSteer);
    externalMotion.set(BUS_KEY, { speed: service.speed, steer, maxSteer });
    physicsWorld.setDynamicPolygon('fleet_' + BUS_KEY, footprint(w.x,w.z,w.yaw,size.size.length,size.size.width),w.y-.1,w.y+3,'Traffic');
    if (service.dwell > 0) lastPlatform = service.next;
    if (occ?.instanceId === BUS_KEY) {
      occ.heading = w.yaw;
      occ.speed = service.speed;
      Object.assign(occ.cameraTarget, {x:w.x,y:w.y+2.2,z:w.z});
      Object.assign(occ.seatWorld, {x:w.x,y:w.y,z:w.z});
      if (requested && service.dwell > 0 && vehicleOccupancy.exit().ok) requested = false;
    }
  }, -2);
  return <>
    <TerminalPavement />
    <FleetCar p={bus} npcDriver />
    {platforms.map((q,i) => <Stop key={q.name} index={i} plate={plate} />)}
  </>;
}

/** The apron covers the swept path of the bus past the end of the shared street. */
function TerminalPavement() {
  const geometry = useMemo(() => {
    const vertices: number[] = [], indices: number[] = [];
    for (const terminal of busTerminals) {
      const first = vertices.length / 3;
      const sections = Math.ceil(Math.abs(terminal.end - terminal.approach));
      for (let i = 0; i <= sections; i++) {
        const s = THREE.MathUtils.lerp(terminal.approach,terminal.end,i/sections);
        for (const side of [-1,1]) {
          const pt = streetPoint(s, terminalCentre + side*terminalWidth(s), terminalHeight(s)+.016);
          vertices.push(pt.x,pt.y,pt.z);
        }
        if (i > 0) {
          const j = first + i*2;
          indices.push(j-2,j-1,j,j-1,j+1,j);
        }
      }
    }
    const mesh = new THREE.BufferGeometry();
    mesh.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));
    mesh.setIndex(indices);
    mesh.computeVertexNormals();
    return mesh;
  }, []);
  useEffect(() => () => geometry.dispose(), [geometry]);
  return <mesh geometry={geometry} receiveShadow>
    <meshStandardMaterial color="#30333a" roughness={.98} side={THREE.DoubleSide} />
  </mesh>;
}
