import * as THREE from 'three';

/** Packed earth: worn patches, small stones and dust, the same every load. Tinted by each material's colour. */
export function earthTexture() {
  const S = 512, c = document.createElement('canvas'), ctx = c.getContext('2d')!;
  let seed = 41;
  const r = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  c.width = c.height = S;
  ctx.fillStyle = '#dedede'; ctx.fillRect(0, 0, S, S);
  // drawn again across each edge, so that the repeats join
  const soft = (x: number, y: number, q: number, rgb: string, a: number) => { for (const dx of [-S, 0, S]) for (const dy of [-S, 0, S]) { if (Math.abs(x + dx - S / 2) > S / 2 + q || Math.abs(y + dy - S / 2) > S / 2 + q) continue; const g = ctx.createRadialGradient(x + dx, y + dy, 0, x + dx, y + dy, q); g.addColorStop(0, `rgba(${rgb},${a})`); g.addColorStop(1, `rgba(${rgb},0)`); ctx.fillStyle = g; ctx.fillRect(x + dx - q, y + dy - q, 2 * q, 2 * q); } };
  const dot = (x: number, y: number, rx: number, ry: number, a: number) => { for (const dx of [-S, 0, S]) for (const dy of [-S, 0, S]) { if (x + dx < -rx - ry || x + dx > S + rx + ry || y + dy < -rx - ry || y + dy > S + rx + ry) continue; ctx.beginPath(); ctx.ellipse(x + dx, y + dy, rx, ry, a, 0, 6.29); ctx.fill(); } };
  for (let i = 0; i < 160; i++) { const light = r() > 0.5; soft(r() * S, r() * S, 20 + r() * 70, light ? '255,250,240' : '70,48,30', light ? 0.16 : 0.13); }
  for (let i = 0; i < 3200; i++) { ctx.fillStyle = ['rgba(60,42,28,0.35)', 'rgba(255,252,244,0.4)', 'rgba(110,84,60,0.35)'][i % 3]; const q = 0.4 + r() * 1.3; dot(r() * S, r() * S, q, q * 0.8, 0); }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4;
  return t;
}
