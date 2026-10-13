/**
 * Dev-only composite recorder: 3D canvas + the real HUD DOM.
 *
 * Screen capture (getDisplayMedia) is blocked in some embedded browsers, and a
 * canvas recording misses the HTML HUD. This draws the WebGL canvas every frame
 * and overlays the live DOM (everything except the canvas), rasterised a few
 * times per second via an SVG foreignObject with computed styles inlined.
 * Web fonts may fall back to system fonts inside the overlay.
 */

// Only properties that affect appearance/layout of the HUD (copying all ~350 is too slow).
const PROPS = [
  'display', 'position', 'top', 'right', 'bottom', 'left', 'width', 'height', 'min-width', 'min-height', 'max-width', 'max-height',
  'margin-top', 'margin-right', 'margin-bottom', 'margin-left', 'padding-top', 'padding-right', 'padding-bottom', 'padding-left',
  'box-sizing', 'flex-direction', 'flex-wrap', 'flex-grow', 'flex-shrink', 'flex-basis', 'align-items', 'align-self', 'justify-content',
  'gap', 'row-gap', 'column-gap', 'grid-template-columns', 'overflow-x', 'overflow-y', 'z-index', 'transform', 'transform-origin', 'opacity',
  'color', 'background-color', 'background-image', 'border-top', 'border-right', 'border-bottom', 'border-left', 'border-radius',
  'box-shadow', 'font-family', 'font-size', 'font-weight', 'font-style', 'line-height', 'letter-spacing', 'text-align',
  'text-transform', 'white-space', 'text-overflow', 'visibility', 'object-fit', 'fill', 'stroke', 'vertical-align',
];

function inlineStyles(src: Element, dst: Element) {
  const cs = getComputedStyle(src);
  const style = (dst as HTMLElement).style;
  if (style) {
    for (const prop of PROPS) style.setProperty(prop, cs.getPropertyValue(prop));
  }
  const s = src.children;
  const d = dst.children;
  for (let i = 0; i < s.length; i++) if (d[i]) inlineStyles(s[i], d[i]);
}

async function rasterizeOverlay(root: HTMLElement, w: number, h: number): Promise<HTMLImageElement | null> {
  const clone = root.cloneNode(true) as HTMLElement;
  inlineStyles(root, clone);
  clone.querySelectorAll('canvas').forEach((c) => c.remove());
  // Form values are not cloned as attributes.
  const srcInputs = root.querySelectorAll('input, textarea');
  clone.querySelectorAll('input, textarea').forEach((el, i) => el.setAttribute('value', (srcInputs[i] as HTMLInputElement).value));
  clone.style.background = 'transparent';
  const xhtml = new XMLSerializer().serializeToString(clone);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><foreignObject x="0" y="0" width="100%" height="100%">${xhtml}</foreignObject></svg>`;
  const img = new Image();
  img.width = w;
  img.height = h;
  const loaded = new Promise<boolean>((res) => {
    img.onload = () => res(true);
    img.onerror = () => res(false);
  });
  img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  return (await loaded) ? img : null;
}

let active: { stop: () => Promise<string> } | null = null;

export function startHudRecording(name: string, fps = 24, hudHz = 2) {
  const glCanvas = document.querySelector('.webgl-container canvas') as HTMLCanvasElement | null;
  const root = document.getElementById('root');
  if (!glCanvas || !root) throw new Error('nothing to record');
  const w = Math.round(window.innerWidth);
  const h = Math.round(window.innerHeight);
  const out = document.createElement('canvas');
  out.width = w;
  out.height = h;
  const ctx = out.getContext('2d')!;
  let hud: HTMLImageElement | null = null;
  let running = true;
  let rasterizing = false;

  const hudTimer = window.setInterval(async () => {
    if (rasterizing) return;
    rasterizing = true;
    const img = await rasterizeOverlay(root, w, h);
    if (img) hud = img;
    rasterizing = false;
  }, 1000 / hudHz);

  const draw = () => {
    if (!running) return;
    ctx.clearRect(0, 0, w, h);
    ctx.drawImage(glCanvas, 0, 0, w, h);
    if (hud) ctx.drawImage(hud, 0, 0, w, h);
    requestAnimationFrame(draw);
  };
  requestAnimationFrame(draw);

  const stream = out.captureStream(fps);
  const mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp9') ? 'video/webm;codecs=vp9' : 'video/webm';
  const recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 5_000_000 });
  const chunks: Blob[] = [];
  recorder.ondataavailable = (e) => e.data.size && chunks.push(e.data);
  const stopped = new Promise<void>((resolve) => (recorder.onstop = () => resolve()));
  recorder.start(500);

  active = {
    stop: async () => {
      running = false;
      clearInterval(hudTimer);
      recorder.stop();
      await stopped;
      const res = await fetch(`/api/save-recording?name=${encodeURIComponent(name)}`, { method: 'POST', body: new Blob(chunks, { type: 'video/webm' }) });
      active = null;
      return (await res.json()).path as string;
    },
  };
}

export async function stopHudRecording(): Promise<string> {
  return active ? active.stop() : 'not recording';
}

/** One-off snapshot of the overlay for checking the rasteriser (dev). */
export async function testHudRaster(): Promise<string> {
  const root = document.getElementById('root')!;
  const img = await rasterizeOverlay(root, innerWidth, innerHeight);
  if (!img) return 'raster failed';
  const c = document.createElement('canvas');
  c.width = innerWidth;
  c.height = innerHeight;
  const ctx = c.getContext('2d')!;
  ctx.drawImage(img, 0, 0);
  try {
    c.toDataURL();
    return 'ok (canvas not tainted)';
  } catch (e) {
    return 'tainted: ' + String(e);
  }
}

if (import.meta.env.DEV) {
  Object.assign(window as unknown as Record<string, unknown>, {
    __startHudRecording: startHudRecording,
    __stopHudRecording: stopHudRecording,
    __testHudRaster: testHudRaster,
  });
}
