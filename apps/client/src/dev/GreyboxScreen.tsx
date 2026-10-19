import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Canvas } from '@react-three/fiber';
import {
  GreyboxScene,
  LABEL_LIMIT,
  VIEW_MODES,
  buildLabels,
  isEditableTarget,
  type ColourBy,
  type RenderStats,
  type ViewMode,
  type Visibility,
} from '../world/greybox/GreyboxScene';
import { SYNTHETIC_FIXTURE } from '../world/greybox/fixture';
import { CONFIDENCE_COLOUR } from '../world/greybox/geometry';
import { prepareWorld, validateWorldData, type Confidence, type PreparedWorld, type WorldData } from '../world/greybox/worldData';

/**
 * Developer inspection viewer for the geographic grey-box:  /?greybox
 *
 * Loads /greybox/world.json (the generated dataset) when it exists; `&src=/path.json` loads another file from this
 * same origin. `&view=top|street|free` picks the starting camera.
 * `&fixture` loads a synthetic test fixture instead, loudly marked as not Wuse II. With none of these it
 * shows an empty grid and says so. Nothing here touches the playable game.
 */
type Load = { state: 'loading' } | { state: 'none'; reason: string } | { state: 'ready'; world: WorldData; notes: string[] };

const DEFAULT_SRC = '/greybox/world.json';
/** A world file larger than this is refused before it is read (the viewer is for a district, not a country). */
const MAX_FILE_BYTES = 200 * 1024 * 1024;

/** `src` may only name a file on this origin over http(s); anything else is refused with a reason. */
function resolveSrc(raw: string | null, base: string = window.location.href): { url: string; shown: string } | { error: string } {
  const text = raw && raw.trim() ? raw.trim() : DEFAULT_SRC;
  let u: URL;
  try {
    u = new URL(text, base);
  } catch {
    return { error: `src "${text.slice(0, 80)}" is not a valid URL.` };
  }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') return { error: `src must be an http(s) path on this server, not ${u.protocol}` };
  if (u.origin !== new URL(base).origin) return { error: `src must be on this origin (${new URL(base).origin}); ${u.origin} is not.` };
  return { url: u.href, shown: u.pathname + u.search };
}

function parseView(raw: string | null): ViewMode {
  return (VIEW_MODES as readonly string[]).includes(raw ?? '') ? (raw as ViewMode) : 'top';
}

// A tiny value channel: the 3D scene writes readings here and small child components subscribe, so a pointer
// move or a stats tick re-renders one little panel instead of the whole screen.
interface Channel<T> {
  get: () => T;
  set: (v: T) => void;
  subscribe: (fn: (v: T) => void) => () => void;
}
function createChannel<T>(initial: T): Channel<T> {
  let value = initial;
  const subs = new Set<(v: T) => void>();
  return {
    get: () => value,
    set: (v) => {
      value = v;
      subs.forEach((fn) => fn(v));
    },
    subscribe: (fn) => {
      subs.add(fn);
      return () => {
        subs.delete(fn);
      };
    },
  };
}
function useChannel<T>(ch: Channel<T>): T {
  const [v, setV] = useState(ch.get);
  useEffect(() => {
    setV(ch.get());
    return ch.subscribe(setV);
  }, [ch]);
  return v;
}

const panel: React.CSSProperties = {
  background: 'rgba(8,12,17,0.82)',
  border: '1px solid #26313d',
  borderRadius: 8,
  padding: '8px 10px',
  color: '#d6dee8',
  fontSize: 12,
  lineHeight: 1.45,
};
const btn = (on: boolean): React.CSSProperties => ({
  padding: '3px 9px',
  borderRadius: 6,
  border: '1px solid ' + (on ? '#5aa2ff' : '#3a4756'),
  background: on ? '#1d3a5f' : '#151c25',
  color: '#e8eef6',
  cursor: 'pointer',
  fontSize: 12,
});

const CursorReadout = memo(function CursorReadout({ channel }: { channel: Channel<{ x: number; y: number } | null> }) {
  const cursor = useChannel(channel);
  return (
    <div style={{ ...panel, position: 'absolute', right: 10, bottom: 10 }} data-testid="greybox-cursor">
      {cursor ? `East ${cursor.x.toFixed(1)} m · North ${cursor.y.toFixed(1)} m` : 'Move the pointer over the ground'}
      <div style={{ color: '#8fa0b3' }}>Local metres from the dataset origin</div>
    </div>
  );
});

const StatsReadout = memo(function StatsReadout({ channel }: { channel: Channel<RenderStats | null> }) {
  const stats = useChannel(channel);
  return (
    <div style={panel} data-testid="greybox-stats">
      <b>Performance</b>
      <div>{stats ? `${stats.fps} fps · ${stats.drawCalls} draw calls · ${stats.triangles.toLocaleString()} triangles` : 'measuring…'}</div>
      <div style={{ color: '#8fa0b3' }}>{stats ? `${stats.geometries} geometries · ${stats.textures} textures` : ''}</div>
    </div>
  );
});

/** The label elements the scene positions every frame: a fixed pool, so the DOM never grows with the dataset. */
const LabelPool = memo(function LabelPool({ container, visible }: { container: React.RefObject<HTMLDivElement | null>; visible: boolean }) {
  return (
    <div ref={container} style={{ position: 'absolute', inset: 0, overflow: 'hidden', pointerEvents: 'none', visibility: visible ? 'visible' : 'hidden' }} data-testid="greybox-labels">
      {Array.from({ length: LABEL_LIMIT }, (_, i) => (
        <div key={i} style={{ position: 'absolute', left: 0, top: 0, display: 'none', padding: '1px 6px', borderRadius: 3, fontSize: 11, whiteSpace: 'nowrap' }} />
      ))}
    </div>
  );
});

/** Shows what went wrong instead of a blank page when the 3D scene throws while rendering. */
class SceneBoundary extends React.Component<{ children: React.ReactNode; resetKey: unknown }, { error: Error | null }> {
  state: { error: Error | null } = { error: null };
  static getDerivedStateFromError(error: unknown) {
    return { error: error instanceof Error ? error : new Error(String(error)) };
  }
  componentDidCatch(error: unknown) {
    console.error('[greybox] the 3D scene failed to render:', error);
  }
  componentDidUpdate(prev: { resetKey: unknown }) {
    if (prev.resetKey !== this.props.resetKey && this.state.error) this.setState({ error: null });
  }
  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    return (
      <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
        <div style={{ ...panel, borderColor: '#d83a3a', color: '#ffc9c9', maxWidth: 560 }} data-testid="greybox-error">
          <b>THE 3D VIEW FAILED TO RENDER.</b>
          <div style={{ marginTop: 4 }}>{error.message || String(error)}</div>
          <div style={{ marginTop: 4, color: '#8fa0b3' }}>The dataset may be malformed, or WebGL may be unavailable. Details are in the browser console.</div>
        </div>
      </div>
    );
  }
}

export const GreyboxScreen: React.FC = () => {
  const params = useMemo(() => new URLSearchParams(window.location.search), []);
  const useFixture = params.has('fixture');
  const srcParam = params.get('src');
  const [load, setLoad] = useState<Load>({ state: 'loading' });
  const [mode, setMode] = useState<ViewMode>(() => parseView(params.get('view')));
  const [vis, setVis] = useState<Visibility>({ roads: true, buildings: true, grid: true, labels: true, junctions: true });
  const [colourBy, setColourBy] = useState<ColourBy>('geometry');
  const [showStats, setShowStats] = useState(true);
  const [showHelp, setShowHelp] = useState(true);
  const [frameSignal, setFrameSignal] = useState(0);
  const labelContainer = useRef<HTMLDivElement>(null);
  const cursorChannel = useMemo(() => createChannel<{ x: number; y: number } | null>(null), []);
  const statsChannel = useMemo(() => createChannel<RenderStats | null>(null), []);
  const onCursor = cursorChannel.set;
  const onStats = statsChannel.set;

  useEffect(() => {
    const ready = (p: PreparedWorld) => setLoad({ state: 'ready', world: p.world, notes: p.notes });
    if (useFixture) {
      const errors = validateWorldData(SYNTHETIC_FIXTURE);
      if (errors.length) setLoad({ state: 'none', reason: `The built-in fixture is invalid: ${errors.slice(0, 3).join('; ')}` });
      else ready(prepareWorld(SYNTHETIC_FIXTURE));
      return;
    }
    const target = resolveSrc(srcParam);
    if ('error' in target) {
      setLoad({ state: 'none', reason: target.error });
      return;
    }
    let cancelled = false;
    const abort = new AbortController();
    (async () => {
      const fail = (reason: string) => {
        if (!cancelled) setLoad({ state: 'none', reason });
      };
      try {
        const res = await fetch(target.url, { cache: 'no-store', signal: abort.signal, redirect: 'error' });
        if (!res.ok) return fail(res.status === 404 ? `No dataset found at ${target.shown} (HTTP 404).` : `Could not load ${target.shown}: HTTP ${res.status} ${res.statusText}`.trim() + '.');
        const length = Number(res.headers.get('content-length'));
        if (length > MAX_FILE_BYTES) return fail(`${target.shown} is ${(length / 1048576).toFixed(0)} MB; the viewer refuses files over ${MAX_FILE_BYTES / 1048576} MB.`);
        const text = await res.text();
        // Vite answers unknown paths with index.html, so a 200 is not proof of data.
        let json: unknown;
        try {
          json = JSON.parse(text);
        } catch {
          return fail(`No dataset found at ${target.shown}.`);
        }
        const errors = validateWorldData(json);
        if (cancelled) return;
        if (errors.length) return fail(`${target.shown} is invalid: ${errors.slice(0, 4).join('; ')}`);
        ready(prepareWorld(json as WorldData));
      } catch (e) {
        if (!cancelled) fail(`Could not load ${target.shown} (${String(e)}).`);
      }
    })();
    return () => {
      cancelled = true;
      abort.abort();
    };
  }, [useFixture, srcParam]);

  const world = load.state === 'ready' ? load.world : null;
  const notes = load.state === 'ready' ? load.notes : [];
  const labels = useMemo(() => buildLabels(world, vis.junctions), [world, vis.junctions]);
  const toggle = useCallback((k: keyof Visibility) => setVis((v) => ({ ...v, [k]: !v[k] })), []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // Not while a key is held down, not for browser shortcuts, and not while typing into a field.
      if (e.repeat || typeof e.key !== 'string' || e.ctrlKey || e.metaKey || e.altKey || isEditableTarget(e.target)) return;
      switch (e.key.toLowerCase()) {
        case '1': setMode('top'); break;
        case '2': setMode('street'); break;
        case '3': setMode('free'); break;
        case 'g': toggle('grid'); break;
        case 'r': toggle('roads'); break;
        case 'b': toggle('buildings'); break;
        case 'l': toggle('labels'); break;
        case 'j': toggle('junctions'); break;
        case 'c': setColourBy((c) => (c === 'geometry' ? 'dimensions' : 'geometry')); break;
        case 'p': setShowStats((s) => !s); break;
        case 'h': setShowHelp((s) => !s); break;
        case 'f': setFrameSignal((n) => n + 1); break;
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [toggle]);

  const counts = useMemo(() => {
    const c: Record<Confidence, { roads: number; buildings: number }> = {
      verified: { roads: 0, buildings: 0 },
      estimated: { roads: 0, buildings: 0 },
      fictional: { roads: 0, buildings: 0 },
    };
    world?.roads.forEach((r) => c[colourBy === 'dimensions' ? r.widthConfidence : r.confidence].roads++);
    world?.buildings.forEach((b) => c[colourBy === 'dimensions' ? b.heightConfidence : b.confidence].buildings++);
    return c;
  }, [world, colourBy]);

  return (
    <div style={{ position: 'fixed', inset: 0, background: '#0b0f14', fontFamily: 'system-ui, sans-serif' }} data-testid="greybox-root">
      <SceneBoundary resetKey={world}>
        <Canvas dpr={[1, 1.5]} camera={{ fov: 50, near: 0.1, far: 8000, position: [0, 150, 0.1] }}>
          <GreyboxScene world={world} mode={mode} vis={vis} frameSignal={frameSignal} colourBy={colourBy} labels={labels} labelContainer={labelContainer} onCursor={onCursor} onStats={onStats} />
        </Canvas>
      </SceneBoundary>

      {/* World labels: a pool of plain DOM elements, positioned by LabelProjector only when the view changes */}
      <LabelPool container={labelContainer} visible={vis.labels} />

      {/* Top-left: title, warning, view and layer controls */}
      <div style={{ position: 'absolute', top: 10, left: 10, display: 'flex', flexDirection: 'column', gap: 8, maxWidth: 360 }}>
        <div style={panel}>
          <div style={{ fontWeight: 700, fontSize: 13 }}>Wuse II grey-box inspector</div>
          <div data-testid="greybox-dataset">{world ? world.name : load.state === 'loading' ? 'Loading…' : 'No dataset loaded'}</div>
          {notes.length > 0 && (
            <div style={{ color: '#8fa0b3' }} data-testid="greybox-notes">
              Cleaned on load: {notes.join('; ')}.
            </div>
          )}
        </div>
        {world?.synthetic && (
          <div style={{ ...panel, borderColor: '#c23db0', color: '#ffd1f4' }} data-testid="greybox-warning">
            <b>SYNTHETIC TEST DATA: NOT WUSE II.</b> This geometry exists only to test the viewer and the data pipeline. It has no geographic meaning.
          </div>
        )}
        {load.state === 'none' && (
          <div style={{ ...panel, borderColor: '#d89a1d', color: '#ffe3a8' }} data-testid="greybox-nodata">
            <b>NO WUSE II DATA LOADED.</b> {load.reason}
            <div style={{ marginTop: 4 }}>
              The real dataset is generated by the geographic pipeline into <code>apps/client/public/greybox/world.json</code>. Add <code>&amp;fixture</code> to the URL to see
              the synthetic test fixture instead.
            </div>
          </div>
        )}
        <div style={panel}>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            <button style={btn(mode === 'top')} onClick={() => setMode('top')}>1 Top-down</button>
            <button style={btn(mode === 'street')} onClick={() => setMode('street')}>2 Street</button>
            <button style={btn(mode === 'free')} onClick={() => setMode('free')}>3 Free</button>
            <button style={btn(false)} onClick={() => setFrameSignal((n) => n + 1)}>F Frame all</button>
          </div>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 6 }}>
            <button style={btn(vis.roads)} onClick={() => toggle('roads')}>R Roads</button>
            <button style={btn(vis.buildings)} onClick={() => toggle('buildings')}>B Buildings</button>
            <button style={btn(vis.grid)} onClick={() => toggle('grid')}>G Grid</button>
            <button style={btn(vis.labels)} onClick={() => toggle('labels')}>L Labels</button>
            <button style={btn(vis.junctions)} onClick={() => toggle('junctions')}>J Junctions</button>
            <button style={btn(colourBy === 'dimensions')} onClick={() => setColourBy((c) => (c === 'geometry' ? 'dimensions' : 'geometry'))}>C Colour: {colourBy === 'geometry' ? 'position' : 'width/height'}</button>
            <button style={btn(showStats)} onClick={() => setShowStats((s) => !s)}>P Stats</button>
            <button style={btn(showHelp)} onClick={() => setShowHelp((s) => !s)}>H Help</button>
          </div>
        </div>
      </div>

      {/* Top-right: statistics, legend, sources */}
      <div style={{ position: 'absolute', top: 10, right: 10, display: 'flex', flexDirection: 'column', gap: 8, maxWidth: 320 }}>
        {showStats && <StatsReadout channel={statsChannel} />}
        <div style={panel}>
          <b>{colourBy === 'geometry' ? 'Position confidence' : 'Width / height confidence'} (colour = trust)</b>
          {(['verified', 'estimated', 'fictional'] as Confidence[]).map((c) => (
            <div key={c} style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <span style={{ width: 12, height: 12, background: CONFIDENCE_COLOUR[c].road, display: 'inline-block', borderRadius: 2 }} />
              <span style={{ width: 12, height: 12, background: CONFIDENCE_COLOUR[c].building, display: 'inline-block', borderRadius: 2 }} />
              <span>
                {c}: {counts[c].roads} roads, {counts[c].buildings} buildings
              </span>
            </div>
          ))}
          {world && (
            <div style={{ color: '#8fa0b3' }} data-testid="greybox-counts">
              {world.landmarks.length} landmarks · {(world.junctions ?? []).length} junctions
            </div>
          )}
        </div>
        {world && (
          <div style={panel}>
            <b>Sources</b>
            <div style={{ color: '#8fa0b3' }}>CRS: {world.crs.name}</div>
            {world.sources.map((s) => (
              <div key={s.id}>
                {s.name} · {s.licence} · retrieved {s.retrieved}
                {s.osmDataTimestamp ? ` · OSM data as of ${s.osmDataTimestamp}` : ''}
                {s.attribution ? ` · ${s.attribution}` : ''}
                {s.sha256 ? ` · sha256 ${s.sha256.slice(0, 10)}…` : ''}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Bottom-left: controls help */}
      {showHelp && (
        <div style={{ ...panel, position: 'absolute', left: 10, bottom: 10, maxWidth: 380 }} data-testid="greybox-help">
          <b>Controls</b>
          <div>1 / 2 / 3: top-down / street-level / free camera · F: frame everything</div>
          <div>Mouse: drag to rotate (top-down: drag to pan), right-drag to pan, wheel to zoom</div>
          <div>W A S D: move (Shift = faster) · Q / E: down / up in free view</div>
          <div>R / B / G / L / J: roads / buildings / grid / labels / junctions · P: stats · H: this help</div>
          <div>C: colour by position confidence or by width/height confidence (amber = estimated)</div>
          <div style={{ color: '#8fa0b3' }}>Grid: thin lines every 10 m, bright lines every 100 m. Red arrow = east, blue = north. At most {LABEL_LIMIT} labels show at once (nearest first).</div>
        </div>
      )}

      {/* Bottom-right: cursor in local metres */}
      <CursorReadout channel={cursorChannel} />
    </div>
  );
};
