import React, { useEffect, useMemo } from 'react';
import * as THREE from 'three';

/**
 * World-space text signage rendered to a CanvasTexture.
 *
 * Replaces drei <Html> for static labels: <Html> mounts a second React root and
 * unmounts it synchronously inside a layout-effect cleanup, which React 19
 * reports as "Attempted to synchronously unmount a root while React was already
 * rendering" (StrictMode remounts, Suspense swaps, screen changes). A texture has
 * no DOM root, costs nothing per frame, depth-sorts with the scene and scales
 * with the world, which suits mobile.
 */

export interface PanelTextLine {
  text: string;
  /** Font size as a fraction of the panel height. */
  size: number;
  weight?: number;
  color: string;
  /** Letter spacing in em. */
  letterSpacing?: number;
  /** Gap above this line as a fraction of the panel height. */
  gapBefore?: number;
}

export interface CanvasTextPanelProps {
  lines: PanelTextLine[];
  /** World size in metres. */
  width: number;
  height: number;
  position?: [number, number, number];
  rotation?: [number, number, number];
  /** Solid colour, or a diagonal gradient [from, to]. */
  background: string | [string, string];
  border?: { color: string; width: number };
  /** Corner radius as a fraction of the panel height. */
  radius?: number;
  fontFamily?: string;
  /** Texture resolution (pixels per metre), capped to 2048 px on the long edge. */
  pixelsPerMetre?: number;
}

const MAX_TEXTURE_EDGE = 2048;

// Manual path: CanvasRenderingContext2D.roundRect is missing in Safari < 16.
function roundedRectPath(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function drawPanel(canvas: HTMLCanvasElement, props: CanvasTextPanelProps) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const { lines, background, border, radius = 0.12, fontFamily = "'Outfit', sans-serif" } = props;
  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);

  // Background
  const r = radius * h;
  const inset = border ? (border.width * h) / 2 : 0;
  roundedRectPath(ctx, inset, inset, w - inset * 2, h - inset * 2, r);
  if (Array.isArray(background)) {
    const grad = ctx.createLinearGradient(0, 0, w, h);
    grad.addColorStop(0, background[0]);
    grad.addColorStop(1, background[1]);
    ctx.fillStyle = grad;
  } else {
    ctx.fillStyle = background;
  }
  ctx.fill();
  if (border) {
    ctx.lineWidth = border.width * h;
    ctx.strokeStyle = border.color;
    ctx.stroke();
  }

  // Text block, vertically centred
  const totalHeight = lines.reduce((sum, l) => sum + l.size * h * 1.2 + (l.gapBefore ?? 0) * h, 0);
  let y = (h - totalHeight) / 2;
  const maxTextWidth = w - Math.max(r, h * 0.12) * 2;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const line of lines) {
    y += (line.gapBefore ?? 0) * h;
    let fontPx = line.size * h;
    const setFont = () => {
      ctx.font = `${line.weight ?? 700} ${fontPx}px ${fontFamily}`;
      if ('letterSpacing' in ctx) {
        (ctx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = `${(line.letterSpacing ?? 0) * fontPx}px`;
      }
    };
    setFont();
    // Shrink to fit rather than overflow the board.
    const measured = ctx.measureText(line.text).width;
    if (measured > maxTextWidth) {
      fontPx *= maxTextWidth / measured;
      setFont();
    }
    ctx.fillStyle = line.color;
    ctx.fillText(line.text, w / 2, y + (line.size * h * 1.2) / 2);
    y += line.size * h * 1.2;
  }
}

export const CanvasTextPanel: React.FC<CanvasTextPanelProps> = (props) => {
  const { width, height, position, rotation, pixelsPerMetre = 160, fontFamily = "'Outfit', sans-serif" } = props;

  const { texture, canvas } = useMemo(() => {
    const scale = Math.min(pixelsPerMetre, MAX_TEXTURE_EDGE / Math.max(width, height));
    const c = document.createElement('canvas');
    c.width = Math.round(width * scale);
    c.height = Math.round(height * scale);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    return { texture: tex, canvas: c };
  }, [width, height, pixelsPerMetre]);

  // Draw now, and again once the web font is available (first paint may use the fallback).
  const signature = JSON.stringify([props.lines, props.background, props.border, props.radius, fontFamily]);
  useEffect(() => {
    let cancelled = false;
    const redraw = () => {
      if (cancelled) return;
      drawPanel(canvas, props);
      texture.needsUpdate = true;
    };
    redraw();
    const weights = new Set(props.lines.map((l) => l.weight ?? 700));
    if (document.fonts?.load) {
      Promise.all([...weights].map((wt) => document.fonts.load(`${wt} 32px ${fontFamily}`)))
        .then(redraw)
        .catch(() => undefined);
    }
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canvas, texture, signature]);

  useEffect(() => () => texture.dispose(), [texture]);

  return (
    <mesh position={position} rotation={rotation}>
      <planeGeometry args={[width, height]} />
      <meshBasicMaterial map={texture} transparent toneMapped={false} />
    </mesh>
  );
};
