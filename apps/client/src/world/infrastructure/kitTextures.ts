/**
 * The bridge kit's textures, all drawn here in code (original work, nothing downloaded): asphalt, cast concrete, precast
 * wall panels, paving slabs, the sign faces and the lamps' light. No Three.js and no document, so a worker can draw them.
 */
import type { ContractSign } from './contract.ts';
import { SIGN_ATLAS, signFaces } from './furniture.ts';

export type Ctx = OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D;
export type TextureName = 'asphalt' | 'concrete' | 'wall' | 'paving' | 'glow' | 'sign' | 'white';
/** size in pixels, and the metres one repeat covers (0: not repeated) */
export const TEXTURES: Record<TextureName, { w: number; h: number; metres: number }> = {
  asphalt: { w: 512, h: 512, metres: 4 }, concrete: { w: 512, h: 512, metres: 4 }, wall: { w: 512, h: 512, metres: 3 }, paving: { w: 512, h: 512, metres: 2.4 },
  glow: { w: 64, h: 64, metres: 0 }, sign: { w: 512 * SIGN_ATLAS.cols, h: 128 * SIGN_ATLAS.rows, metres: 0 }, white: { w: 4, h: 4, metres: 0 },
};
const rng = (seed: number) => () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
/** soft marks that wrap around the edges, so the repeat does not show a seam */
function blots(g: Ctx, n: number, colours: string[], r0: number, r1: number, alpha: number, seed: number, stretch = 1) {
  const r = rng(seed), S = g.canvas.width;
  for (let i = 0; i < n; i++) {
    const x = r() * S, y = r() * S, w = r0 + r() * (r1 - r0); g.fillStyle = colours[Math.floor(r() * colours.length)]; g.globalAlpha = alpha * (0.4 + r() * 0.6);
    for (const dx of [-S, 0, S]) for (const dy of [-S, 0, S]) if (x + dx > -w && x + dx < S + w && y + dy > -w * stretch && y + dy < S + w * stretch) { g.beginPath(); g.ellipse(x + dx, y + dy, w, w * stretch, 0, 0, Math.PI * 2); g.fill(); }
  }
  g.globalAlpha = 1;
}
const fill = (g: Ctx, c: string) => { g.fillStyle = c; g.fillRect(0, 0, g.canvas.width, g.canvas.height); };

/** As the game's own roads (GeoRoads.tsx: same size, colours and layout), so the two meet without a seam. */
function speckle(g: Ctx, s: number, n: number, colours: string[], maxR: number, seed: number) {
  const r = rng(seed); for (let i = 0; i < n; i++) { g.fillStyle = colours[Math.floor(r() * colours.length)]; g.globalAlpha = 0.35 + r() * 0.5; g.beginPath(); g.arc(r() * s, r() * s, 0.4 + r() * maxR, 0, Math.PI * 2); g.fill(); } g.globalAlpha = 1;
}
const asphalt = (g: Ctx, s: number) => {
  fill(g, '#23262b'); speckle(g, s, 3200, ['#1b1e23', '#30343b', '#3a3e46', '#16181c'], 1.6, 7); const r = rng(11);
  for (let i = 0; i < 14; i++) { g.fillStyle = r() > 0.5 ? 'rgba(30,30,30,0.10)' : 'rgba(120,115,105,0.08)'; g.beginPath(); g.ellipse(r() * s, r() * s, 20 + r() * 70, 10 + r() * 40, r() * Math.PI, 0, Math.PI * 2); g.fill(); }
};
const paving = (g: Ctx, s: number) => { // slabs of 0.6 × 0.5 m
  const cols = 4, rows = 5, r = rng(5);
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) { const v = 196 + Math.floor(r() * 26); g.fillStyle = `rgb(${v},${v - 18},${v - 40})`; const off = j % 2 ? s / cols / 2 : 0; for (const dx of [0, -s]) g.fillRect((i * s) / cols + off + dx, (j * s) / rows, s / cols, s / rows); }
  speckle(g, s, 1400, ['rgba(60,40,20,0.22)', 'rgba(255,255,255,0.15)'], 1.2, 9); g.strokeStyle = 'rgba(90,72,50,0.65)'; g.lineWidth = 3;
  for (let j = 0; j <= rows; j++) { g.beginPath(); g.moveTo(0, (j * s) / rows); g.lineTo(s, (j * s) / rows); g.stroke(); }
  for (let j = 0; j < rows; j++) for (let i = 0; i <= cols; i++) { const x = (i * s) / cols + (j % 2 ? s / cols / 2 : 0); g.beginPath(); g.moveTo(x % s, (j * s) / rows); g.lineTo(x % s, ((j + 1) * s) / rows); g.stroke(); }
};
const concrete = (g: Ctx, s: number) => { const px = s / 4;
  fill(g, '#c3beb3'); blots(g, 26, ['#b3ada1', '#d0cbc0', '#a9a398'], 26, 90, 0.22, 5); blots(g, 1500, ['#9d978b', '#dad6cc', '#8e887d'], 0.5, 1.6, 0.35, 23);
  blots(g, 36, ['#8c8579', '#968f82'], 1.5, 4, 0.16, 31, 18); // rain streaks
  g.strokeStyle = 'rgba(95,88,76,0.42)'; g.lineWidth = 1.6; for (const m of [0, 2]) { g.strokeRect(m * px, -4, 0.01, 4 * px + 8); g.beginPath(); g.moveTo(0, m * px + 1); g.lineTo(4 * px, m * px + 1); g.stroke(); } // formwork joints
  g.fillStyle = 'rgba(70,64,55,0.5)'; for (const x of [0.5, 1.5, 2.5, 3.5]) for (const y of [0.5, 1.5, 2.5, 3.5]) { g.beginPath(); g.arc(x * px, y * px, 2.4, 0, 7); g.fill(); } // tie holes
};
const wall = (g: Ctx, s: number) => { const px = s / 3; // precast panels, 1.5 m square
  fill(g, '#b5ae9f'); blots(g, 30, ['#a69f8f', '#c4bdae'], 20, 70, 0.25, 11); blots(g, 1600, ['#8f887a', '#cfc9bb'], 0.5, 1.8, 0.35, 41);
  const p = 1.5 * px;
  for (const x of [0, 1]) for (const y of [0, 1]) {
    g.fillStyle = `rgba(${(x + y) % 2 ? '120,112,98' : '215,208,194'},0.10)`; g.fillRect(x * p, y * p, p, p);
    g.strokeStyle = 'rgba(255,250,238,0.35)'; g.lineWidth = 3; g.strokeRect(x * p + 7, y * p + 7, p - 14, p - 14);
    g.strokeStyle = 'rgba(62,56,46,0.75)'; g.lineWidth = 4; g.strokeRect(x * p, y * p, p, p);
    g.fillStyle = 'rgba(40,36,30,0.7)'; g.beginPath(); g.arc(x * p + p / 2, y * p + p * 0.86, 4.5, 0, 7); g.fill(); // weep hole
    g.fillStyle = 'rgba(84,76,62,0.16)'; g.fillRect(x * p + p / 2 - 5, y * p + p * 0.86, 10, p * 0.14);
  }
};
const glow = (g: Ctx, s: number) => { fill(g, '#000'); const r = g.createRadialGradient(s / 2, s / 2, 2, s / 2, s / 2, s / 2 - 1); r.addColorStop(0, 'rgba(255,214,150,0.5)'); r.addColorStop(0.35, 'rgba(255,207,140,0.36)'); r.addColorStop(0.7, 'rgba(255,200,130,0.13)'); r.addColorStop(1, 'rgba(255,190,120,0)'); g.fillStyle = r; g.fillRect(0, 0, s, s); };

/** Generic faces: white on green for directions, the usual red-bordered shapes for regulation and warning. No logos. */
function signAtlas(g: Ctx, signs: ContractSign[]) {
  const { faces } = signFaces(signs), W = 512, H = 128, font = (px: number) => `700 ${px}px Arial, Helvetica, sans-serif`;
    faces.forEach((s, i) => {
      g.save(); g.translate((i % SIGN_ATLAS.cols) * W, Math.floor(i / SIGN_ATLAS.cols) * H); g.beginPath(); g.rect(0, 0, W, H); g.clip();
      const cm = 100, w = s.w * cm, h = s.h * cm; g.scale(W / w, H / h); // draw in centimetres: the cell is stretched back on the sign
      g.textAlign = 'center'; g.textBaseline = 'middle';
      if (s.kind === 'guide') {
        g.fillStyle = '#0b6b3a'; g.fillRect(0, 0, w, h); g.strokeStyle = '#f4f4ef'; g.lineWidth = 4; g.strokeRect(6, 6, w - 12, h - 12); g.fillStyle = '#f7f7f2';
        const left = s.arrow === 'ahead-left', tw = s.arrow ? w - 90 : w - 40; let px = Math.min(52, (h - 36) / s.text.length / 1.15); g.font = font(px); while (s.text.some((t) => g.measureText(t).width > tw)) { px -= 1; g.font = font(px); }
        s.text.forEach((t, k) => g.fillText(t, (left ? 70 : 20) + tw / 2, h / 2 + (k - (s.text.length - 1) / 2) * px * 1.2));
        if (s.arrow) { g.translate(left ? 48 : w - 48, h / 2); g.rotate(left ? -Math.PI / 4 : Math.PI / 4); g.beginPath(); for (const [x, y] of [[0, -38], [24, -8], [9, -8], [9, 36], [-9, 36], [-9, -8], [-24, -8]]) g.lineTo(x, y); g.fill(); }
      } else {
        g.fillStyle = '#8f959a'; g.fillRect(0, 0, w, h); g.translate(w / 2, h / 2); const r = w / 2 - 3;
        if (s.kind === 'merge') { g.beginPath(); g.moveTo(0, -r); g.lineTo(r, r * 0.8); g.lineTo(-r, r * 0.8); g.closePath(); g.fillStyle = '#c8202a'; g.fill(); g.beginPath(); g.moveTo(0, -r + 20); g.lineTo(r - 17, r * 0.8 - 9); g.lineTo(-r + 17, r * 0.8 - 9); g.closePath(); g.fillStyle = '#fff'; g.fill(); g.strokeStyle = '#16181b'; g.lineWidth = 8; if (s.arrow === 'from-left') g.scale(-1, 1); g.beginPath(); g.moveTo(-3, r * 0.66); g.lineTo(-3, -8); g.moveTo(15, r * 0.66); g.quadraticCurveTo(14, 12, -2, 4); g.stroke(); }
        else { g.beginPath(); g.arc(0, 0, r, 0, 7); g.fillStyle = '#c8202a'; g.fill(); if (s.kind === 'noentry') { g.fillStyle = '#fff'; g.fillRect(-r * 0.68, -8, r * 1.36, 16); } else { g.beginPath(); g.arc(0, 0, r - 9, 0, 7); g.fillStyle = '#fff'; g.fill(); g.fillStyle = '#16181b'; g.font = font(27); g.fillText(s.text[0], 0, 0); for (const k of [-1, 1]) { g.beginPath(); g.moveTo(0, k * 17); g.lineTo(-7, k * 28); g.lineTo(7, k * 28); g.fill(); } } }
      }
      g.restore();
    });
}

export function drawTexture(name: TextureName, g: Ctx, signs: ContractSign[]) {
  const s = g.canvas.width;
  if (name === 'sign') signAtlas(g, signs); else if (name === 'white') fill(g, '#fff'); else ({ asphalt, concrete, wall, paving, glow })[name](g, s);
}
