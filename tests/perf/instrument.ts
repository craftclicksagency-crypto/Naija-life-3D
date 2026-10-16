/**
 * Measurement-only instrumentation injected into the page by the perf benchmark.
 * Nothing here ships with the game: it is added with page.addInitScript / page.evaluate.
 *
 *  - frame timing: a requestAnimationFrame loop recording every frame interval;
 *  - React commits: a minimal React DevTools hook counting commits per renderer
 *    (react-dom = HUD, @react-three/fiber = 3D scene) and components rendered per commit;
 *  - (dev only) per-useFrame-callback CPU time, renderer CPU submit time and collision cost,
 *    by wrapping the R3F subscriber refs, gl.render and the physics world methods.
 */

/** Installed before any page script runs. `countReact` enables the DevTools-hook pass. */
export function initScript({ countReact }: { countReact: boolean }) {
  const w = window as unknown as Record<string, unknown>;
  const perf = {
    frames: [] as number[],
    recording: false,
    last: 0,
    react: {} as Record<string, { commits: number; fibers: number }>,
  };
  w.__perf = perf;
  const loop = (t: number) => {
    if (perf.recording && perf.last) perf.frames.push(t - perf.last);
    perf.last = t;
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);

  if (!countReact) return;
  // Minimal DevTools hook: React registers each renderer with inject() and reports commits.
  let nextId = 1;
  const names = new Map<number, string>();
  const PerformedWork = 1;
  const countRendered = (fiber: { child: unknown; sibling: unknown; flags: number; alternate: unknown; tag: number } | null): number => {
    let n = 0;
    const stack = [fiber];
    while (stack.length) {
      const f = stack.pop() as typeof fiber;
      if (!f) continue;
      // Function (0), class (1), forwardRef (11), memo (14/15) components that did work this commit.
      if ((f.tag === 0 || f.tag === 1 || f.tag === 11 || f.tag === 14 || f.tag === 15) && (f.flags & PerformedWork || !f.alternate)) n++;
      stack.push(f.child as typeof fiber, f.sibling as typeof fiber);
    }
    return n;
  };
  w.__REACT_DEVTOOLS_GLOBAL_HOOK__ = {
    renderers: new Map(),
    supportsFiber: true,
    isDisabled: false,
    inject(renderer: { rendererPackageName?: string }) {
      const id = nextId++;
      names.set(id, renderer.rendererPackageName ?? `renderer-${id}`);
      return id;
    },
    onCommitFiberRoot(id: number, root: { current: { child: unknown } }) {
      if (!perf.recording) return;
      const name = names.get(id) ?? String(id);
      const r = (perf.react[name] ??= { commits: 0, fibers: 0 });
      r.commits++;
      r.fibers += countRendered(root.current.child as never);
    },
    onCommitFiberUnmount() {},
    onPostCommitFiberRoot() {},
    onScheduleFiberRoot() {},
    checkDCE() {},
    setStrictMode() {},
  };
}

/** Dev build only: wraps useFrame callbacks, gl.render and physics queries with timers. */
export function installDevTimers() {
  const w = window as unknown as Record<string, any>;
  const state = w.__r3fGame;
  if (!state) return { ok: false, reason: 'no __r3fGame (not a dev build)' };
  const t = (w.__perfTimers = { cb: {} as Record<string, { ms: number; calls: number }>, render: { ms: 0, calls: 0 }, physics: {} as Record<string, { ms: number; calls: number }> });
  const LABELS: [RegExp, string][] = [
    [/resolveObstacleCollision|getGroundHeight/, 'player movement + collision (LocalPlayer)'],
    [/animator\.update/, 'character animation (GltfCharacter)'],
    [/consumeCameraDelta/, 'camera follow (ThirdPersonCamera)'],
    [/onMetricsUpdate|frameCountRef/, 'FPS meter (FrameStatsMonitor)'],
    [/fleet|nearShown|PRELOAD|HYSTERESIS|setNear\(\{/, 'vehicle LOD (VehicleFleet)'],
    [/testRoute/, 'test route (RouteMarkers)'],
    [/clock/, 'route marker pulse (RouteMarkers)'],
    [/setNear/, 'building interior LOD (BuildingShell)'],
    [/shadow|light/i, 'sun / shadow follow (StreetLifeLighting)'],
    [/animTimeRef|cadence/, 'procedural character (CharacterView)'],
  ];
  const label = (fn: () => void) => {
    const src = String(fn);
    for (const [re, name] of LABELS) if (re.test(src)) return name;
    return `other: ${src.slice(0, 60).replace(/\s+/g, ' ')}`;
  };
  const subs = state.internal.subscribers as { ref: { current: (...a: unknown[]) => unknown } }[];
  for (const s of subs) {
    if ((s.ref as { __timed?: boolean }).__timed) continue;
    let fn = s.ref.current;
    const name = label(fn);
    const timed = (...a: unknown[]) => {
      const t0 = performance.now();
      const r = fn(...a);
      const e = (t.cb[name] ??= { ms: 0, calls: 0 });
      e.ms += performance.now() - t0;
      e.calls++;
      return r;
    };
    Object.defineProperty(s.ref, 'current', { get: () => timed, set: (v) => (fn = v), configurable: true });
    (s.ref as { __timed?: boolean }).__timed = true;
  }
  const gl = state.gl;
  if (!gl.__timed) {
    const orig = gl.render.bind(gl);
    gl.render = (...a: unknown[]) => {
      const t0 = performance.now();
      orig(...a);
      t.render.ms += performance.now() - t0;
      t.render.calls++;
    };
    gl.__timed = true;
  }
  const phys = w.__physics;
  if (phys && !phys.__timed) {
    for (const m of ['resolveObstacleCollision', 'getGroundHeight', 'raycast', 'ceilingAt', 'isInsideBounds']) {
      const orig = phys[m].bind(phys);
      phys[m] = (...a: unknown[]) => {
        const t0 = performance.now();
        const r = orig(...a);
        const e = (t.physics[m] ??= { ms: 0, calls: 0 });
        e.ms += performance.now() - t0;
        e.calls++;
        return r;
      };
    }
    phys.__timed = true;
  }
  return { ok: true, subscribers: subs.length, colliders: phys?.colliders?.length ?? null };
}

/** Scene inventory (dev build): draw calls, triangles, textures and an estimate of texture memory. */
export function sceneInventory() {
  const w = window as unknown as Record<string, any>;
  const state = w.__r3fGame;
  if (!state) return null;
  const info = state.gl.info;
  const textures = new Map<string, number>();
  let meshes = 0, instanced = 0, castShadow = 0, materials = new Set<string>();
  state.scene.traverse((o: any) => {
    if (!o.isMesh) return;
    meshes++;
    if (o.isInstancedMesh) instanced++;
    if (o.castShadow) castShadow++;
    for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
      materials.add(m.uuid);
      for (const v of Object.values(m)) {
        const tex = v as any;
        if (tex && tex.isTexture && tex.image) {
          const img = tex.image;
          const wpx = img.width ?? img.videoWidth ?? 0, hpx = img.height ?? img.videoHeight ?? 0;
          textures.set(tex.uuid, wpx * hpx * 4 * (tex.generateMipmaps === false ? 1 : 4 / 3));
        }
      }
    }
  });
  let lights = 0, shadowLights = 0;
  state.scene.traverse((o: any) => {
    if (o.isLight) {
      lights++;
      if (o.castShadow) shadowLights++;
    }
  });
  // Largest textures with an owner name, to see where texture memory goes.
  const owners = new Map<string, { mb: number; size: string; owner: string }>();
  state.scene.traverse((o: any) => {
    if (!o.isMesh) return;
    for (const m of Array.isArray(o.material) ? o.material : [o.material])
      for (const [k, v] of Object.entries(m)) {
        const tex = v as any;
        if (!tex || !tex.isTexture || !tex.image || owners.has(tex.uuid)) continue;
        const wpx = tex.image.width ?? 0, hpx = tex.image.height ?? 0;
        let named: any = o;
        while (named && !named.name) named = named.parent;
        owners.set(tex.uuid, { mb: Math.round(((wpx * hpx * 4 * 4) / 3 / 1048576) * 10) / 10, size: `${wpx}x${hpx}`, owner: `${named?.name ?? '?'} · ${m.name || m.type} · ${k}` });
      }
  });
  const topTextures = [...owners.values()].sort((a, b) => b.mb - a.mb).slice(0, 12);
  return {
    topTextures,
    drawCalls: info.render.calls,
    triangles: info.render.triangles,
    geometriesInGPU: info.memory.geometries,
    texturesInGPU: info.memory.textures,
    sceneMeshes: meshes,
    instancedMeshes: instanced,
    shadowCasters: castShadow,
    materials: materials.size,
    lights,
    shadowLights,
    shadowMapSize: (() => {
      let s = 0;
      state.scene.traverse((o: any) => o.isLight && o.castShadow && (s = Math.max(s, o.shadow.mapSize.x)));
      return s;
    })(),
    textureMemoryMB: Math.round(([...textures.values()].reduce((a, b) => a + b, 0) / 1048576) * 10) / 10,
    pixelRatio: state.gl.getPixelRatio(),
    canvas: `${state.gl.domElement.width}x${state.gl.domElement.height}`,
    subscribers: state.internal.subscribers.length,
  };
}
