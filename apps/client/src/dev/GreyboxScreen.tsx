import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Canvas } from '@react-three/fiber';
import { GreyboxScene, buildLabels, type ColourBy, type RenderStats, type ViewMode, type Visibility } from '../world/greybox/GreyboxScene';
import { SYNTHETIC_FIXTURE } from '../world/greybox/fixture';
import { CONFIDENCE_COLOUR } from '../world/greybox/geometry';
import { validateWorldData, type Confidence, type WorldData } from '../world/greybox/worldData';

/**
 * Developer inspection viewer for the geographic grey-box:  /?greybox
 *
 * Loads /greybox/world.json (the generated dataset) when it exists; `&src=/path.json` loads another file.
 * `&fixture` loads a synthetic test fixture instead, loudly marked as not Wuse II. With none of these it
 * shows an empty grid and says so. Nothing here touches the playable game.
 */
type Load = { state: 'loading' } | { state: 'none'; reason: string } | { state: 'ready'; world: WorldData };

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

export const GreyboxScreen: React.FC = () => {
  const params = useMemo(() => new URLSearchParams(window.location.search), []);
  const useFixture = params.has('fixture');
  const [load, setLoad] = useState<Load>({ state: 'loading' });
  const [mode, setMode] = useState<ViewMode>((params.get('view') as ViewMode) || 'top');
  const [vis, setVis] = useState<Visibility>({ roads: true, buildings: true, grid: true, labels: true, junctions: true });
  const [colourBy, setColourBy] = useState<ColourBy>('geometry');
  const [showStats, setShowStats] = useState(true);
  const [showHelp, setShowHelp] = useState(true);
  const [frameSignal, setFrameSignal] = useState(0);
  const [cursor, setCursor] = useState<{ x: number; y: number } | null>(null);
  const [stats, setStats] = useState<RenderStats | null>(null);
  const labelContainer = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (useFixture) {
      setLoad({ state: 'ready', world: SYNTHETIC_FIXTURE });
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(params.get('src') ?? '/greybox/world.json', { cache: 'no-store' });
        const text = await res.text();
        // Vite answers unknown paths with index.html, so a 200 is not proof of data.
        let json: unknown;
        try {
          json = JSON.parse(text);
        } catch {
          if (!cancelled) setLoad({ state: 'none', reason: `No dataset found at ${params.get('src') ?? '/greybox/world.json'}.` });
          return;
        }
        const errors = validateWorldData(json);
        if (cancelled) return;
        if (errors.length) setLoad({ state: 'none', reason: `world.json is invalid: ${errors.slice(0, 3).join('; ')}` });
        else setLoad({ state: 'ready', world: json as WorldData });
      } catch (e) {
        if (!cancelled) setLoad({ state: 'none', reason: `Could not load /greybox/world.json (${String(e)}).` });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [useFixture, params]);

  const world = load.state === 'ready' ? load.world : null;
  const labels = useMemo(() => buildLabels(world, vis.junctions), [world, vis.junctions]);
  const toggle = (k: keyof Visibility) => setVis((v) => ({ ...v, [k]: !v[k] }));

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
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
  }, []);

  const onCursor = useCallback((c: { x: number; y: number } | null) => setCursor(c), []);
  const onStats = useCallback((s: RenderStats) => setStats(s), []);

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
      <Canvas dpr={[1, 1.5]} camera={{ fov: 50, near: 0.1, far: 8000, position: [0, 150, 0.1] }}>
        <GreyboxScene world={world} mode={mode} vis={vis} frameSignal={frameSignal} colourBy={colourBy} labels={labels} labelContainer={labelContainer} onCursor={onCursor} onStats={onStats} />
      </Canvas>

      {/* World labels: plain DOM, positioned every frame by LabelProjector */}
      <div ref={labelContainer} style={{ position: 'absolute', inset: 0, overflow: 'hidden', pointerEvents: 'none', visibility: vis.labels ? 'visible' : 'hidden' }} data-testid="greybox-labels">
        {labels.map((l) => (
          <div
            key={l.id}
            style={{
              position: 'absolute',
              left: 0,
              top: 0,
              display: 'none',
              padding: '1px 6px',
              borderRadius: 3,
              fontSize: 11,
              whiteSpace: 'nowrap',
              background: l.kind === 'road' ? 'rgba(0,0,0,0.65)' : l.kind === 'junction' ? 'rgba(255,225,77,0.92)' : 'rgba(255,255,255,0.92)',
              color: l.kind === 'road' ? '#fff' : '#111',
            }}
          >
            {l.text}
          </div>
        ))}
      </div>

      {/* Top-left: title, warning, view and layer controls */}
      <div style={{ position: 'absolute', top: 10, left: 10, display: 'flex', flexDirection: 'column', gap: 8, maxWidth: 360 }}>
        <div style={panel}>
          <div style={{ fontWeight: 700, fontSize: 13 }}>Wuse II grey-box inspector</div>
          <div data-testid="greybox-dataset">{world ? world.name : load.state === 'loading' ? 'Loading…' : 'No dataset loaded'}</div>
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
        {showStats && (
          <div style={panel} data-testid="greybox-stats">
            <b>Performance</b>
            <div>{stats ? `${stats.fps} fps · ${stats.drawCalls} draw calls · ${stats.triangles.toLocaleString()} triangles` : 'measuring…'}</div>
            <div style={{ color: '#8fa0b3' }}>{stats ? `${stats.geometries} geometries · ${stats.textures} textures` : ''}</div>
          </div>
        )}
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
        </div>
        {world && (
          <div style={panel}>
            <b>Sources</b>
            <div style={{ color: '#8fa0b3' }}>CRS: {world.crs.name}</div>
            {world.sources.map((s) => (
              <div key={s.id}>
                {s.name} · {s.licence} · retrieved {s.retrieved}{s.attribution ? ` · ${s.attribution}` : ''}{s.sha256 ? ` · sha256 ${s.sha256.slice(0, 10)}…` : ''}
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
          <div style={{ color: '#8fa0b3' }}>Grid: thin lines every 10 m, bright lines every 100 m. Red arrow = east, blue = north.</div>
        </div>
      )}

      {/* Bottom-right: cursor in local metres */}
      <div style={{ ...panel, position: 'absolute', right: 10, bottom: 10 }} data-testid="greybox-cursor">
        {cursor ? `East ${cursor.x.toFixed(1)} m · North ${cursor.y.toFixed(1)} m` : 'Move the pointer over the ground'}
        <div style={{ color: '#8fa0b3' }}>Local metres from the dataset origin</div>
      </div>
    </div>
  );
};
