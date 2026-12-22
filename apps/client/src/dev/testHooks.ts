/**
 * DEV-ONLY hooks for automated browser tests (tests/mobile). Imported from main.tsx only
 * when import.meta.env.DEV, so production builds never include them.
 *
 * Observation helpers are read-only. `setup.*` helpers change state and are only for
 * labelled test setup (never for movement acceptance).
 */
import { actionTestTools } from '../gameplay/gameActions';
import { sky } from '../engine/sky/sky';
import * as THREE from 'three';
import { worldToStreet, streetPoint } from '../world/streetlife/layout';
import { groundAt } from '../world/streetlife/physics';
import { playerPlacement } from '../engine/playerPlacement';
import { physicsWorld } from '../engine/physics/collision';
import { RESTAURANT_COUNTER, economy } from '../gameplay/demoEconomy';
import { vehicleOccupancy, accessPointsWorld } from '../gameplay/vehicleOccupancy';
import { VEHICLE_MODELS_ACTIVE } from '../world/vehicles/vehicleAvailability';
import { localPlayerMotion } from '../engine/playerMotion';
import { cameraMode } from '../engine/camera/cameraMode';
import { vehicleDriving } from '../gameplay/vehicleDriving';
import { refreshFleetColliders } from '../world/vehicles/FleetVehicles';
import { getStreetNpcSnapshots } from '../gameplay/streetNpcs';
import { inputManager } from '../engine/input/InputManager';

type R3FState = { camera: THREE.Camera; gl: THREE.WebGLRenderer };
const w = window as unknown as {
  __playerPos?: THREE.Vector3;
  __r3fGame?: R3FState;
  __naijaTest?: unknown;
};

// Counts vehicle entries/exits and when they happened (performance.now(), the same clock as
// DOM event timestamps), so tests can check the transition lock against real tap timing.
const vehicleTransitions = { enters: 0, exits: 0, times: [] as number[] };
let lastOccupied: string | null = vehicleOccupancy.get().occupied?.instanceId ?? null;
vehicleOccupancy.subscribe(() => {
  const now = vehicleOccupancy.get().occupied?.instanceId ?? null;
  if (now && !lastOccupied) vehicleTransitions.enters++;
  if (!now && lastOccupied) vehicleTransitions.exits++;
  if (!!now !== !!lastOccupied) vehicleTransitions.times.push(performance.now());
  lastOccupied = now;
});

const hooks = {
  /** Player in the world (spawned) and the street physics registered. */
  ready: () => !!w.__playerPos && !!w.__r3fGame && (w.__playerPos.x !== 0 || w.__playerPos.z !== 0),
  /** Player position in street (s, u) and world (x, z) coordinates, and vehicle state. */
  player: () => {
    const p = w.__playerPos ?? new THREE.Vector3();
    const st = worldToStreet(p.x, p.z);
    return { s: st.s, u: st.u, x: p.x, z: p.z, inVehicle: vehicleOccupancy.get().occupied?.instanceId ?? null };
  },
  /** The player's current horizontal speed (m/s) and animation state, from the live motion. */
  motion: () => ({ speed: Math.hypot(localPlayerMotion.velocity.x, localPlayerMotion.velocity.z), animation: localPlayerMotion.animation }),
  /** The player's rest pose ('sit' | 'lie') or null, from the game's own motion (a test importing the module itself can get a separate copy). */
  pose: () => localPlayerMotion.pose ?? null,
  /** What the player's movement sees from the touch controls (a stalled walk reports it). */
  inputState: () => ({ joystick: { ...inputManager.joystickVector }, touchActive: inputManager.isTouchActive, seated: localPlayerMotion.isSeated }),
  /** Camera forward/right on the ground plane (world), to steer the joystick toward a target. */
  cameraBasis: () => {
    const cam = w.__r3fGame!.camera;
    const f = new THREE.Vector3();
    cam.getWorldDirection(f);
    f.y = 0;
    f.normalize();
    return { fx: f.x, fz: f.z, rx: -f.z, rz: f.x, yaw: Math.atan2(f.x, f.z) };
  },
  /** Camera position, view direction and mode (first / third person). */
  camera: () => {
    const cam = w.__r3fGame!.camera;
    const d = new THREE.Vector3();
    cam.getWorldDirection(d);
    return { x: cam.position.x, y: cam.position.y, z: cam.position.z, dx: d.x, dy: d.y, dz: d.z, mode: cameraMode.get() };
  },
  /** World point for a street coordinate. */
  worldPoint: (s: number, u: number) => {
    const p = streetPoint(s, u, 0);
    return { x: p.x, z: p.z };
  },
  vehicleAccess: (instanceId: string) => accessPointsWorld(instanceId).map((a) => ({ id: a.id, x: a.world.x, z: a.world.z, ...worldToStreet(a.world.x, a.world.z) })),
  occupancy: () => vehicleOccupancy.get(),
  /** Whether vehicle models are in play (false while the old models are withdrawn; see vehicleAvailability.ts). */
  vehiclesAvailable: () => VEHICLE_MODELS_ACTIVE,
  vehicleTransitions: () => ({ ...vehicleTransitions }),
  economy: () => economy.get(),
  /** Live street NPCs (read-only snapshot for diagnostics and automated playtests). */
  streetNpcs: () => getStreetNpcSnapshots(),
  /** Renderer counters for the last frame. */
  renderInfo: () => {
    const info = w.__r3fGame!.gl.info;
    return { calls: info.render.calls, triangles: info.render.triangles, geometries: info.memory.geometries, textures: info.memory.textures };
  },
  /** Frames per second measured with requestAnimationFrame (emulation FPS, not phone FPS). */
  fps: (ms = 2000) =>
    new Promise<number>((resolve) => {
      let n = 0;
      const t0 = performance.now();
      const step = () => {
        n++;
        if (performance.now() - t0 < ms) requestAnimationFrame(step);
        else resolve((n * 1000) / (performance.now() - t0));
      };
      requestAnimationFrame(step);
    }),
  /**
   * DIAGNOSTICS ONLY (FPS investigation): temporarily hide objects or switch the shadow pass
   * off to attribute frame cost. Never used by acceptance tests; nothing persists.
   */
  perf: {
    /** Meshes, triangles and draw-call-sized parts under objects whose name starts with `prefix`. */
    countByPrefix: (prefix: string) => {
      let objects = 0, meshes = 0, triangles = 0;
      const materials = new Set<string>();
      const scene = (w.__r3fGame as unknown as { scene: THREE.Scene }).scene;
      scene.traverse((o) => {
        if (!o.name.startsWith(prefix)) return;
        objects++;
        o.traverse((m) => {
          const mesh = m as THREE.Mesh;
          if (!mesh.isMesh) return;
          meshes++;
          const g = mesh.geometry;
          triangles += (g.index ? g.index.count : g.attributes.position.count) / 3;
          for (const mat of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) materials.add(mat.uuid);
        });
      });
      return { objects, meshes, triangles: Math.round(triangles), materials: materials.size };
    },
    setVisibleByPrefix: (prefix: string, visible: boolean) => {
      const scene = (w.__r3fGame as unknown as { scene: THREE.Scene }).scene;
      let n = 0;
      scene.traverse((o) => {
        if (o.name.startsWith(prefix)) {
          o.visible = visible;
          n++;
        }
      });
      return n;
    },
    setShadows: (on: boolean) => {
      const gl = w.__r3fGame!.gl;
      gl.shadowMap.autoUpdate = on;
      gl.shadowMap.needsUpdate = on;
      return gl.shadowMap.enabled;
    },
    pixelRatio: () => w.__r3fGame!.gl.getPixelRatio(),
  },
  setup: {
    /** SETUP ONLY: credit test money (a labelled transaction), e.g. to buy a car in automated tests. */
    grantMoney: (amount: number) => economy.refundOnce(`qa_money_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`, 'qa_setup', 'Test setup', 'Test money (automated test setup)', amount).ok,
    /** SETUP ONLY: place the player at a street position (deterministic test start points). */
    placePlayerAt: (s: number, u: number, yaw = 0) => {
      const p = streetPoint(s, u, groundAt(s, u));
      playerPlacement.request({ x: p.x, y: p.y, z: p.z, yaw });
    },
    /** SETUP ONLY: as placePlayerAt, with the camera straight behind the player (screenshots of a view). */
    placePlayerFacing: (s: number, u: number, yaw = 0) => {
      const p = streetPoint(s, u, groundAt(s, u));
      playerPlacement.requestWithCamera({ x: p.x, y: p.y, z: p.z, yaw });
    },
    /** SETUP ONLY: place the player at a world position (geographic districts, NL-WUSE2-TM). */
    placePlayerWorld: (x: number, y: number, z: number, yaw = 0) => {
      const gy = physicsWorld.getPlayerGroundHeight(x, z, y); // the given height picks the floor in a club with floors above one another
      playerPlacement.request({ x, y: Number.isFinite(gy) ? gy : y, z, yaw });
    },
    /** SETUP ONLY: as placePlayerWorld, with the camera straight behind the player (screenshots of a view). */
    placePlayerWorldFacing: (x: number, y: number, z: number, yaw = 0) => {
      const gy = physicsWorld.getPlayerGroundHeight(x, z, y); // the given height picks the floor in a club with floors above one another
      playerPlacement.requestWithCamera({ x, y: Number.isFinite(gy) ? gy : y, z, yaw });
    },
    /** SETUP ONLY: put a loaded car (placement key, e.g. an owned car's id) at a world pose, at rest (benchmarks). */
    placeCar: (key: string, x: number, z: number, yaw: number) => { const ok = vehicleDriving.place(key, x, z, yaw); refreshFleetColliders(); return ok; },
    /** SETUP ONLY: deterministic demo economy (starting wallet, empty bag and storage). */
    resetEconomy: () => economy.reset(),
    /**
     * SETUP ONLY: puts food in the Bag through the normal restaurant order rules, placed at
     * the counter's coordinates (fixture for Bag and storage tests).
     */
    giveTakeaway: (lines: Record<string, number>) => {
      const c = streetPoint(RESTAURANT_COUNTER.s, RESTAURANT_COUNTER.u, 0);
      return economy.placeRestaurantOrder(c.x, c.z, 'takeaway', lines, `test-fixture-${Date.now()}-${Math.random()}`);
    },
    /** SETUP ONLY: hold every paid action's answer this long, as a slow network would (UIX-10 pending-state tests). */
    setActionDelay: (ms: number) => actionTestTools.setLocalDelay(ms),
    /** SETUP ONLY: hunger and energy as if time had passed (needs tests); goes through the save reader like a loaded game. */
    setNeeds: (hunger: number, energy: number) => economy.hydrate({ ...economy.get(), needs: { hunger, energy, asOf: Date.now() } }).ok,
    /** SETUP ONLY: rent or buy a home through the normal housing rules (it is charged from the wallet). */
    takeHome: (homeId: 'slum_room' | 'no12', tenure: 'rent' | 'own' = 'rent') => economy.takeHome(homeId, tenure, sky.now().day),
  },
};

w.__naijaTest = hooks;
export type NaijaTestHooks = typeof hooks;
