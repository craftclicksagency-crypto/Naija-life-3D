import React, { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame, useThree } from '@react-three/fiber';
import { atOnce } from '../../engine/timeSlice';
import { DAYLIGHT } from '../../engine/scene/daylight';
import { physicsWorld } from '../../engine/physics/collision';
import { altitude, lookOf, moonTowards, sunTowards, type RGB, type SkyLook } from '../../engine/sky/skyCore';
import { sky } from '../../engine/sky/sky';
import { createSkyDome, prepareSky, skyEnvironment } from '../../engine/sky/skyDome';
import { createRain } from '../../engine/sky/rainfall';
import { MAX_GLOWS, MAX_POOLS, createNightGlow, type Glow, type Pool } from '../../engine/sky/nightGlow';
import { allLamps, applyToMaterials, lampVersion, type Lamp } from '../../engine/sky/nightLights';
import { setRainSound, thunder } from '../../engine/sky/weatherSound';
import { vehicleOccupancy } from '../../gameplay/vehicleOccupancy';
import { carMotion } from '../../gameplay/vehicleDriving';
import { dynamicPlacementList } from '../vehicles/vehiclePlacements';
import { fleetSpecOf } from '../vehicles/fleet';
import { VEHICLE_LAMPS } from '../vehicles/vehicleLamps';
import { TAXI_KEY } from '../../gameplay/taxiCar';
import { taxiDriver } from '../../gameplay/taxiDriver';

/**
 * Time of day and weather in a world: sky, clouds, haze, light from the sky, rain, lightning and night glow, all from the
 * one clock in engine/sky. Each world keeps its own directional light (they frame shadows differently) and reads `sunlight`.
 * The number of lights, shadows and fog kinds never changes here, so no shader is ever rebuilt by the hour or the weather.
 */
export const sunlight = {
  /** Towards the sun or moon in this world; moves in half-degree steps so shadows do not crawl. `turn` counts them. */
  towards: new THREE.Vector3(0, 1, 0), turn: 0,
  colour: new THREE.Color('#fff4e2'), power: 2.8,
};
const HALF_DEGREE = Math.cos((0.5 * Math.PI) / 180);
const onScreen = (c: THREE.Color, [r, g, b]: RGB) => c.setRGB(r, g, b, THREE.SRGBColorSpace);
const REACH = 130;

/** A car's lamps in the world: model-local [x, y, z], mirrored across the car unless x is 0 (a bike's single lamp). */
function lampsAt(w: { x: number; y: number; z: number; yaw: number; pitch?: number }, [x, y, z]: [number, number, number], out: (x: number, y: number, z: number) => void) {
  const fx = Math.sin(w.yaw), fz = Math.cos(w.yaw), rise = Math.tan(-(w.pitch ?? 0));
  for (const k of x === 0 ? [0] : [-1, 1]) out(w.x + fx * z + fz * x * k, w.y + y + rise * z, w.z + fz * z - fx * x * k);
}

/** Where a lamp's light meets the ground, measured once; null while the ground under it is not loaded. */
const under = new WeakMap<Lamp, { y: number; sx: number; sz: number }>();
function groundUnder(l: Lamp) {
  const known = under.get(l);
  if (known) return known;
  const at = (dx: number, dz: number) => physicsWorld.getGroundHeight(l.x + dx, l.z + dz), y = at(0, 0);
  if (l.y - y < 1.5 || l.y - y > 14) return null;
  const g = { y: y + 0.07, sx: (at(4, 0) - at(-4, 0)) / 8, sz: (at(0, 4) - at(0, -4)) / 8 };
  under.set(l, g);
  return g;
}

/** Made once and kept for both worlds, so travelling or the first rain builds nothing. */
let kept: { dome: ReturnType<typeof createSkyDome>; rain: ReturnType<typeof createRain>; glow: ReturnType<typeof createNightGlow> } | null = null;
function skyParts() {
  if (!kept) {
    atOnce(prepareSky());
    kept = { dome: createSkyDome(), rain: createRain(), glow: createNightGlow() };
    for (const m of [kept.dome.mesh, kept.rain.mesh, ...kept.glow.meshes]) { m.geometry.userData.shared = true; (m.material as THREE.Material).userData.shared = true; }
  }
  return kept;
}

interface Props {
  /** Turns a direction of the Abuja frame (x east, z south) into this world's. Wuse II is the Abuja frame. */
  turn?: (x: number, z: number) => [number, number];
}

export const WorldSky: React.FC<Props> = ({ turn }) => {
  const { gl, scene } = useThree();
  const hemisphere = useRef<THREE.HemisphereLight>(null);
  const made = useMemo(skyParts, []);
  useEffect(() => {
    const all = new THREE.Group(), camera = new THREE.PerspectiveCamera();
    all.add(...[made.dome.mesh, made.rain.mesh, ...made.glow.meshes].map((m) => new THREE.Mesh(m.geometry, m.material)));
    void gl.compileAsync(all, camera).catch(() => undefined); // rain and lamps are hidden until needed: their shaders are ready by then
    return () => setRainSound(0, false);
  }, [made, gl]);
  const own = useRef({ since: Infinity, look: null as SkyLook | null, sun: new THREE.Vector3(), moon: new THREE.Vector3(), flash: 0, nextFlash: 12, lampsAt: -1, lampsAge: Infinity, near: [] as Lamp[] });

  useEffect(() => {
    const before = { background: scene.background, fog: scene.fog, environment: scene.environment, strength: scene.environmentIntensity, exposure: gl.toneMappingExposure };
    scene.background = new THREE.Color();
    // the same kind on both sides of the estate's entrance: shaders are built for one kind, and walking over rebuilds none
    scene.fog = new THREE.FogExp2(DAYLIGHT.haze.color, DAYLIGHT.haze.density);
    scene.environment = skyEnvironment(gl);
    own.current.since = Infinity;
    return () => { scene.background = before.background; scene.fog = before.fog; scene.environment = before.environment; scene.environmentIntensity = before.strength; gl.toneMappingExposure = before.exposure; };
  }, [gl, scene]);

  useFrame(({ camera, clock }, dt) => {
    const o = own.current, s = sky.state();
    sky.step(Math.min(dt, 0.25)); // a stall or a hidden page does not jump the clock
    // the hour and the weather change slowly: five times a second is smooth
    if ((o.since += dt) > 0.2) {
      o.since = 0;
      const l = (o.look = lookOf(s));
      const place = (v: THREE.Vector3, [x, y, z]: RGB) => { const [a, b] = turn ? turn(x, z) : [x, z]; return v.set(a, y, b); };
      place(o.sun, sunTowards(s.minute)); place(o.moon, moonTowards(s.minute));
      const to = l.moonlit ? o.moon : o.sun;
      if (to.dot(sunlight.towards) < HALF_DEGREE) { sunlight.towards.copy(to); sunlight.turn++; }
      onScreen(sunlight.colour, l.light); sunlight.power = l.lightPower;
      const h = hemisphere.current;
      if (h) { onScreen(h.color, l.fillSky); onScreen(h.groundColor, l.fillGround); }
      scene.environmentIntensity = l.skyLight; gl.toneMappingExposure = l.exposure;
      if (scene.background instanceof THREE.Color) onScreen(scene.background, l.horizon);
      const f = scene.fog;
      if (f) onScreen(f.color, l.horizon);
      if (f instanceof THREE.FogExp2) f.density = DAYLIGHT.haze.density * l.haze;
      // pictures drawn without lighting are multiplied in linear light
      applyToMaterials(l.lamps, l.unlit.map((v) => Math.pow(v, 2.2)) as RGB, s.wet);
      setRainSound(s.air.rain, Number.isFinite(physicsWorld.ceilingAt(camera.position.x, camera.position.z)));
    }
    const l = o.look!;

    // lightning: one soft flash at a time, never a flicker, with the thunder behind it
    o.flash *= Math.exp(-dt * 5);
    if (s.air.storm > 0.5 && (o.nextFlash -= dt) <= 0) {
      const far = Math.random();
      o.flash = 1 - 0.5 * far; o.nextFlash = 14 + Math.random() * 26;
      thunder(0.6 + far * 3.5, 1 - 0.6 * far);
    }
    if (hemisphere.current) hemisphere.current.intensity = l.fillPower + o.flash * 0.9;

    const t = clock.elapsedTime;
    // clouds cross the sky in step with the game's clock, so a saved game comes back under the same sky
    made.dome.set(l, o.sun, o.moon, s.day * 720 + s.minute / 2, o.flash, altitude(sunTowards(s.minute)) > -3 ? Math.max(0, 1 - 1.4 * s.air.cloud * s.air.cloud) * s.air.sun : 0);
    const roofed = s.air.rain > 0.02 && Number.isFinite(physicsWorld.ceilingAt(camera.position.x, camera.position.z));
    made.rain.set(roofed ? 0 : s.air.rain, t, [l.horizon[0] * 0.8 + 0.16, l.horizon[1] * 0.8 + 0.17, l.horizon[2] * 0.8 + 0.2]);

    // hazard lights: the ride-hailing car flashes them while it waits for the passenger and while they get out, day or night
    const taxiNow = taxiDriver.state(), hazardCar = taxiNow === 'waiting' || taxiNow === 'arrived' ? dynamicPlacementList().find((p) => p.key === TAXI_KEY) : undefined;
    const night = l.lamps > 0.02;
    made.glow.set(night ? Math.max(l.lamps, hazardCar ? 0.8 : 0) : hazardCar ? 1 : 0, scene.fog instanceof THREE.FogExp2 ? scene.fog.density * 1.5 : 0.001 * l.haze);
    if (!night && !hazardCar) return;
    const pools: Pool[] = [], glows: Glow[] = [];
    const hz = hazardCar?.world && VEHICLE_LAMPS[hazardCar.type];
    if (hazardCar?.world && hz && Math.floor(t * 2.6) % 2 === 0) {
      const amber = (x: number, y: number, z: number) => glows.push({ x, y, z, size: 0.24, r: 0.95, g: 0.42, b: 0.02 });
      // a little further out than the head and tail glows, where the indicators sit
      lampsAt(hazardCar.world, [hz.head[0] + 0.06, hz.head[1], hz.head[2]], amber);
      lampsAt(hazardCar.world, [hz.tail[0] + 0.06, hz.tail[1], hz.tail[2]], amber);
    }
    if (!night) { made.glow.fill(pools, glows); return; }
    const c = camera.position;
    if ((o.lampsAge += dt) > 0.4 || o.lampsAt !== lampVersion()) {
      o.lampsAge = 0; o.lampsAt = lampVersion();
      const d2 = (a: Lamp) => (a.x - c.x) ** 2 + (a.z - c.z) ** 2;
      o.near = allLamps().filter((a) => d2(a) < REACH * REACH).sort((a, b) => d2(a) - d2(b)).slice(0, MAX_POOLS);
    }
    const driven = vehicleOccupancy.get().occupied?.instanceId;
    for (const p of dynamicPlacementList()) {
      const w = p.world, spec = fleetSpecOf(p.type);
      if (!w || !spec || (w.x - c.x) ** 2 + (w.z - c.z) ** 2 > 90 * 90) continue;
      // lights are on in the player's car and in any car that is being driven
      if (p.key !== driven && Math.abs(carMotion(p.key)?.speed ?? 0) < 0.2 && !p.key.startsWith('traffic_')) continue;
      const fx = Math.sin(w.yaw), fz = Math.cos(w.yaw), half = spec.collision.length / 2, side = spec.collision.width * 0.36, gx = w.x + fx * (half + 6.5), gz = w.z + fz * (half + 6.5);
      const rise = Math.tan(-(w.pitch ?? 0));
      pools.push({ x: gx, y: w.y + rise * (half + 6.5) + 0.08, z: gz, w: 2.9, l: 7, yaw: w.yaw, sx: fx * rise, sz: fz * rise, r: 0.36, g: 0.33, b: 0.25 });
      const lamps = VEHICLE_LAMPS[p.type];
      if (lamps) { // on the model's own headlights and taillights
        lampsAt(w, lamps.head, (x, y, z) => glows.push({ x, y, z, size: 0.3, r: 0.6, g: 0.55, b: 0.42 }));
        lampsAt(w, lamps.tail, (x, y, z) => glows.push({ x, y, z, size: 0.18, r: 0.7, g: 0.05, b: 0.03 }));
      } else for (const k of [-1, 1]) { // a vehicle not yet measured: the corners of its collision box
        const sx = fz * side * k, sz = -fx * side * k;
        glows.push({ x: w.x + fx * half + sx, y: w.y + 0.68, z: w.z + fz * half + sz, size: 0.34, r: 0.6, g: 0.55, b: 0.42 });
        glows.push({ x: w.x - fx * half + sx, y: w.y + 0.8, z: w.z - fz * half + sz, size: 0.2, r: 0.7, g: 0.05, b: 0.03 });
      }
    }
    for (const a of o.near) {
      const g = groundUnder(a);
      if (g && pools.length < MAX_POOLS) pools.push({ x: a.x, y: g.y, z: a.z, w: 8.5, l: 8.5, yaw: 0, sx: g.sx, sz: g.sz, r: 0.36, g: 0.3, b: 0.19 });
      if (glows.length < MAX_GLOWS) glows.push({ x: a.x, y: a.y - 0.05, z: a.z, size: 0.75, r: 0.75, g: 0.62, b: 0.38 });
    }
    made.glow.fill(pools, glows);
  });

  return (<>
    <hemisphereLight ref={hemisphere} args={['#e8f1fa', '#b59a72', 0.52]} />
    <primitive object={made.dome.mesh} />
    <primitive object={made.rain.mesh} />
    {made.glow.meshes.map((m) => <primitive key={m.name} object={m} />)}
  </>);
};

/** Lamps in a merged geometry of equal boxes (the solar lights' heads): the middle of each box. */
export function lampsInBoxes(geometry: THREE.BufferGeometry, pointsPerBox = geometry.index ? 24 : 36): Lamp[] {
  const p = geometry.getAttribute('position'), out: Lamp[] = [];
  for (let i = 0; i + pointsPerBox <= p.count; i += pointsPerBox) {
    let x = 0, y = 0, z = 0;
    for (let k = i; k < i + pointsPerBox; k++) { x += p.getX(k); y += p.getY(k); z += p.getZ(k); }
    out.push({ x: x / pointsPerBox, y: y / pointsPerBox, z: z / pointsPerBox });
  }
  return out;
}
