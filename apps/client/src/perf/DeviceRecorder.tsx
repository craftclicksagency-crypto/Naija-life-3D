import React, { useEffect, useRef } from 'react';
import { useFrame, useStore, useThree } from '@react-three/fiber';
import { registerPlugin, Capacitor } from '@capacitor/core';
import { deviceProfile, deviceProfileForced, forceDeviceProfile, gpuName } from '../engine/deviceProfile';
import { localPlayerMotion } from '../engine/playerMotion';
import { vehicleOccupancy } from '../gameplay/vehicleOccupancy';
import { drivingState } from '../gameplay/vehicleDriving';
import { FrameStats, activityOf } from './recorderCore';

/**
 * Device test recorder: only in the build made with `vite build --mode android-perf`, never in a normal or release build.
 *
 * Records on the phone itself: frame times per place and activity, every freeze with its likely cause (shaders compiled,
 * models loaded, position), loading times, memory, and touch delay. The report is saved every 5 s, so a crash leaves
 * the report of the session that crashed, marked as not closed. Nothing is sent anywhere: "Share" opens Android's share sheet.
 */
interface NativePerf {
  sample(): Promise<Record<string, number | boolean | string>>;
  save(o: { name: string; text: string }): Promise<{ path: string }>;
  share(o: { name: string }): Promise<void>;
}
const Native = Capacitor.isNativePlatform() ? registerPlugin<NativePerf>('NaijaPerf') : null;

interface Props { screen: string; opening: boolean; location: string; phase: string; menu: boolean; quality: string }
interface Freeze { at: number; ms: number; where: string; x: number; z: number; shaders: number; textures: number; geometries: number; loaded: string[] }

const started = performance.now();
const secs = (t = performance.now()) => Math.round(t / 100) / 10; // since the page opened
const sessionName = `naija-perf-${new Date().toISOString().replace(/[:.]/g, '-')}-${deviceProfile}.json`;
const MAX_FREEZES = 400, MAX_MEMORY = 1000;

const rec = {
  stats: new Map<string, FrameStats>(), all: new FrameStats(),
  freezes: [] as Freeze[], marks: [] as { name: string; at: number }[], memory: [] as Record<string, unknown>[],
  touch: { handler: new FrameStats(), frame: new FrameStats() },
  scene: new Map<string, { calls: number; triangles: number; textures: number; geometries: number; programs: number }>(),
  closed: false, errors: [] as string[], contextLost: 0, canvas: '', quality: '',
};
const mark = (name: string) => { if (rec.marks.length < 300) rec.marks.push({ name, at: secs() }); };

function report() {
  const obj = (m: Map<string, FrameStats>) => Object.fromEntries([...m].map(([k, v]) => [k, v.summary()]));
  return {
    format: 1, session: sessionName, closedNormally: rec.closed, minutes: Math.round((performance.now() - started) / 6000) / 10,
    device: {
      userAgent: navigator.userAgent, gpu: gpuName, cores: navigator.hardwareConcurrency,
      memoryGB: (navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? null,
      screen: `${window.innerWidth}x${window.innerHeight} @${window.devicePixelRatio}`, canvas: rec.canvas,
      profile: deviceProfile, profileForced: deviceProfileForced, graphics: rec.quality,
    },
    overall: rec.all.summary(), byActivity: obj(rec.stats),
    touchDelayMs: {
      note: 'handler: finger to game code. frame: finger to the first frame drawn after it (screen scan-out not included).',
      handler: rec.touch.handler.summary(), frame: rec.touch.frame.summary(),
    },
    sceneMaximums: Object.fromEntries(rec.scene), marks: rec.marks, freezes: rec.freezes, memory: rec.memory,
    contextLost: rec.contextLost, errors: rec.errors,
  };
}
let saving = false;
async function save() {
  if (!Native || saving) return;
  saving = true;
  try { await Native.save({ name: sessionName, text: JSON.stringify(report()) }); }
  catch (e) { if (rec.errors.length < 50) rec.errors.push('save: ' + String(e)); }
  finally { saving = false; }
}

/** Touch delay: from the event's own time stamp to our listener, and to the end of the next drawn frame. */
let pendingTouch = 0;
function onTouch(e: TouchEvent) {
  const age = performance.now() - e.timeStamp;
  if (age < 0 || age > 10000) return;
  rec.touch.handler.add(age);
  if (!pendingTouch) pendingTouch = e.timeStamp;
}

/** Small panel, drawn outside React so that it does not add renders of its own. */
function installPanel() {
  const box = document.createElement('div');
  box.style.cssText = 'position:fixed;left:50%;top:calc(env(safe-area-inset-top,0px) + 2px);transform:translateX(-50%);z-index:99999;font:700 11px monospace;color:#fff;background:rgba(0,0,0,.7);border-radius:6px;padding:3px 8px;pointer-events:auto;touch-action:manipulation;text-align:center';
  const line = document.createElement('div'); line.textContent = 'REC'; line.style.whiteSpace = 'nowrap'; box.append(line); // short: in portrait a longer label covered the pause button
  const menu = document.createElement('div'); menu.style.cssText = 'display:none;margin-top:4px;gap:6px;flex-direction:column'; box.append(menu);
  const detail = document.createElement('div'); menu.append(detail);
  line.onclick = () => { menu.style.display = menu.style.display === 'none' ? 'flex' : 'none'; };
  const button = (text: string, run: () => void) => {
    const b = document.createElement('button'); b.textContent = text;
    b.style.cssText = 'font:700 13px sans-serif;padding:10px 12px;border:1px solid #888;border-radius:6px;background:#1d6a3a;color:#fff';
    b.onclick = run; menu.append(b);
  };
  button('Save and share report', () => { rec.closed = true; void save().then(() => Native?.share({ name: sessionName })).catch((e) => { detail.textContent = 'Share failed: ' + String(e); }); });
  const other = deviceProfile === 'low' ? 'full' : 'low';
  button(`Restart with ${other === 'low' ? 'LOW-END' : 'ORIGINAL'} graphics`, () => { rec.closed = true; void save().finally(() => { forceDeviceProfile(other); location.reload(); }); });
  button('Restart with automatic graphics', () => { rec.closed = true; void save().finally(() => { forceDeviceProfile(null); location.reload(); }); });
  document.body.append(box);
  return { line, detail, remove: () => box.remove() };
}

export const DeviceRecorder: React.FC<Props> = (props) => {
  const gl = useThree((s) => s.gl);
  const store = useStore();
  const live = useRef(props); live.current = props;
  const last = useRef(0), before = useRef({ programs: 0, textures: 0, geometries: 0 }), recent = useRef(new FrameStats());

  useEffect(() => { mark(`screen ${props.screen}`); }, [props.screen]);
  useEffect(() => { mark(props.opening ? 'loading cover up' : 'loading cover gone'); }, [props.opening]);
  useEffect(() => { mark(`${props.location} ${props.phase}`); }, [props.location, props.phase]);
  useEffect(() => { rec.quality = props.quality; mark(`graphics ${props.quality}`); }, [props.quality]);

  // the game stops drawing on purpose behind the title menu, the map and the wardrobe: that time is not a frame.
  // The wait from drawing again to the first frame is real, and is kept as a mark.
  const resumed = useRef(0);
  useEffect(() => store.subscribe((s, was) => {
    if (s.frameloop === was.frameloop) return;
    last.current = 0; pendingTouch = 0;
    resumed.current = s.frameloop === 'never' ? 0 : performance.now();
    mark(s.frameloop === 'never' ? 'drawing paused' : 'drawing resumed');
  }), [store]);

  useEffect(() => {
    const panel = installPanel(), canvas = gl.domElement;
    const error = (e: ErrorEvent) => { if (rec.errors.length < 50) rec.errors.push(`${secs()} ${e.message}`); };
    const rejected = (e: PromiseRejectionEvent) => { if (rec.errors.length < 50) rec.errors.push(`${secs()} ${String(e.reason)}`); };
    const lost = () => { rec.contextLost++; mark('WebGL context lost'); void save(); };
    // time in the background is not a freeze
    const visibility = () => { last.current = 0; pendingTouch = 0; mark(document.hidden ? 'background' : 'foreground'); rec.closed = document.hidden; void save(); };
    window.addEventListener('touchstart', onTouch, { capture: true, passive: true });
    window.addEventListener('touchmove', onTouch, { capture: true, passive: true });
    window.addEventListener('error', error); window.addEventListener('unhandledrejection', rejected);
    document.addEventListener('visibilitychange', visibility); canvas.addEventListener('webglcontextlost', lost);
    performance.setResourceTimingBufferSize?.(5000);
    const second = window.setInterval(() => {
      const s = recent.current; recent.current = new FrameStats();
      if (!s.frames) return;
      const fps = Math.round((s.frames * 1000) / s.ms);
      panel.line.textContent = `REC ${fps}`;
      if (!rec.closed) panel.detail.textContent = `${fps} fps · worst ${Math.round(s.max)} ms · ${deviceProfile}`;
    }, 1000);
    const five = window.setInterval(() => {
      if (document.hidden) return;
      const heap = (performance as Performance & { memory?: { usedJSHeapSize: number } }).memory;
      const m: Record<string, unknown> = { at: secs(), jsHeapMB: heap ? Math.round(heap.usedJSHeapSize / 1048576) : null };
      rec.canvas = `${canvas.width}x${canvas.height}`;
      void (Native ? Native.sample().then((n) => Object.assign(m, n), () => undefined) : Promise.resolve()).then(() => {
        if (rec.memory.length < MAX_MEMORY) rec.memory.push(m);
        return save();
      });
    }, 5000);
    return () => {
      panel.remove(); window.clearInterval(second); window.clearInterval(five);
      window.removeEventListener('touchstart', onTouch, { capture: true }); window.removeEventListener('touchmove', onTouch, { capture: true });
      window.removeEventListener('error', error); window.removeEventListener('unhandledrejection', rejected);
      document.removeEventListener('visibilitychange', visibility); canvas.removeEventListener('webglcontextlost', lost);
    };
  }, [gl]);

  useFrame(() => {
    const now = performance.now(), dt = last.current ? now - last.current : 0;
    const t0 = last.current; last.current = now;
    if (pendingTouch) {
      const stamp = pendingTouch; pendingTouch = 0;
      // this frame draws right after the frame callbacks; the message runs once it has been handed to the GPU
      const ch = new MessageChannel(); ch.port1.onmessage = () => { rec.touch.frame.add(performance.now() - stamp); ch.port1.close(); }; ch.port2.postMessage(0);
    }
    if (resumed.current) { mark(`first frame ${Math.round(now - resumed.current)} ms after drawing resumed`); resumed.current = 0; }
    if (!dt) return;
    const p = live.current, m = localPlayerMotion, occ = vehicleOccupancy.get().occupied;
    const speed = occ ? drivingState.speed : Math.hypot(m.velocity.x, m.velocity.z);
    const where = `${p.location} · ${p.opening ? 'loading' : activityOf({ menu: p.menu, playing: p.screen === 'world', inVehicle: !!occ, driver: !!occ?.driver, speed })}`;
    let s = rec.stats.get(where); if (!s) rec.stats.set(where, (s = new FrameStats()));
    s.add(dt); recent.current.add(dt);
    if (!p.opening) rec.all.add(dt);
    const i = gl.info, now3 = { programs: i.programs?.length ?? 0, textures: i.memory.textures, geometries: i.memory.geometries };
    const c = rec.scene.get(where) ?? { calls: 0, triangles: 0, textures: 0, geometries: 0, programs: 0 };
    c.calls = Math.max(c.calls, i.render.calls); c.triangles = Math.max(c.triangles, i.render.triangles);
    c.textures = Math.max(c.textures, now3.textures); c.geometries = Math.max(c.geometries, now3.geometries); c.programs = Math.max(c.programs, now3.programs);
    rec.scene.set(where, c);
    if (dt > 250 && rec.freezes.length < MAX_FREEZES) {
      const loaded = performance.getEntriesByType('resource').filter((r) => { const e = (r as PerformanceResourceTiming).responseEnd; return e > t0 - 300 && e <= now; })
        .map((r) => r.name.split('/').slice(-2).join('/')).slice(0, 12);
      rec.freezes.push({ at: secs(now), ms: Math.round(dt), where, x: Math.round(m.position.x), z: Math.round(m.position.z),
        shaders: now3.programs - before.current.programs, textures: now3.textures - before.current.textures, geometries: now3.geometries - before.current.geometries, loaded });
    }
    before.current = now3;
  });
  return null;
};
