import React, { useState } from 'react';
import { Canvas } from '@react-three/fiber';
import { StreetLifeScene } from '../world/streetlife/StreetLifeScene';
import { ReferenceCamera } from '../world/streetlife/ReferenceCamera';
import { REFERENCE_CAMERA } from '../world/streetlife/layout';
import type { GraphicsQuality } from '../types';

/**
 * Dev tool: open with ?refView to compare the reconstruction against the reference
 * photo through the dedicated reference camera, at the photo's exact 2:1 aspect.
 * Modes: render, overlay (adjustable opacity), side-by-side. The photo is only used
 * here for comparison; it is served from docs/ by the dev server and never shipped.
 */
const REFERENCE_URL = '/__reference/wuse2_street_life.webp';

type Mode = 'render' | 'overlay' | 'side';

/** Saves the current reference-camera render as PNG under docs/reference/renders/ (dev server). */
async function captureRender(name: string): Promise<string> {
  const canvas = document.querySelector('#ref-render canvas') as HTMLCanvasElement | null;
  if (!canvas) throw new Error('No render canvas');
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
  const res = await fetch(`/api/save-image?name=${encodeURIComponent(name)}`, { method: 'POST', body: blob });
  return (await res.json()).path;
}
(window as unknown as { __captureRef: typeof captureRender }).__captureRef = captureRender;

export const ReferenceViewScreen: React.FC = () => {
  const params = new URLSearchParams(window.location.search);
  const [mode, setMode] = useState<Mode>((params.get('mode') as Mode) ?? 'render');
  const [opacity, setOpacity] = useState(Number(params.get('opacity') ?? 0.5));
  const [quality, setQuality] = useState<GraphicsQuality>((params.get('quality') as GraphicsQuality) ?? 'high');
  const width = Number(params.get('w') ?? 0) || undefined;

  const frameStyle: React.CSSProperties = {
    position: 'relative',
    width: width ? `${width}px` : mode === 'side' ? '50%' : '100%',
    aspectRatio: `${REFERENCE_CAMERA.aspect}`,
    flex: '0 0 auto',
  };

  const render = (
    <div style={frameStyle} id="ref-render">
      <Canvas
        shadows
        dpr={1}
        gl={{ preserveDrawingBuffer: true, antialias: true }}
        camera={{ near: 0.2, far: 2500 }}
        onCreated={(state) => ((window as unknown as { __r3f: unknown }).__r3f = state)}
      >
        <StreetLifeScene quality={quality} shadowMapSize={quality === 'high' ? 2048 : 1024} />
        <ReferenceCamera />
      </Canvas>
      {mode === 'overlay' && (
        <img
          src={REFERENCE_URL}
          alt="reference"
          style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', opacity, pointerEvents: 'none' }}
        />
      )}
    </div>
  );

  return (
    <div style={{ position: 'fixed', inset: 0, background: '#111', color: '#ddd', fontFamily: 'system-ui', fontSize: 12, overflow: 'auto' }}>
      <div style={{ display: 'flex', gap: 8, padding: 6, alignItems: 'center', flexWrap: 'wrap' }}>
        <strong>Reference camera</strong>
        {(['render', 'overlay', 'side'] as Mode[]).map((m) => (
          <button key={m} onClick={() => setMode(m)} style={{ fontWeight: m === mode ? 700 : 400 }}>{m}</button>
        ))}
        <label>
          opacity <input type="range" min={0} max={1} step={0.05} value={opacity} onChange={(e) => setOpacity(Number(e.target.value))} />
        </label>
        <select value={quality} onChange={(e) => setQuality(e.target.value as GraphicsQuality)}>
          <option value="low">low</option>
          <option value="medium">medium</option>
          <option value="high">high</option>
        </select>
      </div>
      <div style={{ display: 'flex', width: '100%' }}>
        {render}
        {mode === 'side' && (
          <div style={{ ...frameStyle }}>
            <img src={REFERENCE_URL} alt="reference" style={{ width: '100%', height: '100%', display: 'block' }} />
          </div>
        )}
      </div>
    </div>
  );
};
