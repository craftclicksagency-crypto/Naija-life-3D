import * as THREE from 'three';
import { seededRandom } from './layout';
import { atOnce, type Job } from '../../engine/timeSlice';
import { glowAtNight, wetWithRain } from '../../engine/sky/nightLights';

/**
 * Procedural textures and shared materials for the Wuse 2 Street Life scene.
 *
 * Everything is generated in code (no downloaded assets, no licences to track).
 * Textures tile in real-world metres (geometry UVs are in metres), are at most
 * 1024 px, and every material is created once and shared by all meshes.
 */

type Ctx = CanvasRenderingContext2D;

function canvas(w: number, h: number): [HTMLCanvasElement, Ctx] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')!];
}

function finish(c: HTMLCanvasElement, metresX: number, metresY: number, srgb = true): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(1 / metresX, 1 / metresY);
  t.anisotropy = 8;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function* speckle(ctx: Ctx, w: number, h: number, count: number, rand: () => number, colors: string[], maxR = 1.6): Job {
  for (let i = 0; i < count; i++) {
    if (i && i % 500 === 0) {
      // another drawing may be made while this one waits, but on its own canvas
      yield;
    }
    ctx.fillStyle = colors[Math.floor(rand() * colors.length)];
    ctx.globalAlpha = 0.15 + rand() * 0.35;
    ctx.beginPath();
    ctx.arc(rand() * w, rand() * h, 0.3 + rand() * maxR, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

/** Medium-grey asphalt with fine aggregate and faint wheel-track darkening. Tile 4 × 4 m. */
function* asphaltTexture(): Job<THREE.CanvasTexture> {
  const [c, ctx] = canvas(1024, 1024);
  const r = seededRandom(11);
  ctx.fillStyle = '#282b30';
  ctx.fillRect(0, 0, 1024, 1024);
  yield* speckle(ctx, 1024, 1024, 26000, r, ['#1f2227', '#353940', '#23262b', '#41464e', '#1a1d21'], 1.4);
  // Patchy tonal variation
  for (let i = 0; i < 40; i++) {
    ctx.fillStyle = r() > 0.5 ? 'rgba(0,0,0,0.05)' : 'rgba(255,255,255,0.035)';
    ctx.beginPath();
    ctx.ellipse(r() * 1024, r() * 1024, 60 + r() * 180, 40 + r() * 120, r() * 3, 0, Math.PI * 2);
    ctx.fill();
  }
  return finish(c, 4, 4);
}

/**
 * Large rectangular sandstone-tone slabs (0.9 m across × 0.6 m along, staggered),
 * as on the reference's left sidewalk. Tile 3.6 × 3.6 m.
 */
function* slabTexture(seed: number, base: [number, number, number], slabAcross = 0.9, slabAlong = 0.6): Job<THREE.CanvasTexture> {
  // Tile = whole numbers of slabs on both axes, so repeats never leave a seam.
  const cols = Math.max(2, Math.round(3.6 / slabAcross));
  // Even row count keeps the half-slab stagger continuous across tile repeats.
  const rowsRaw = Math.max(2, Math.round(3.6 / slabAlong));
  const rows = rowsRaw + (rowsRaw % 2);
  const metresX = cols * slabAcross;
  const metresY = rows * slabAlong;
  const px = 1024 / Math.max(metresX, metresY);
  const [c, ctx] = canvas(Math.round(metresX * px), Math.round(metresY * px));
  const size = Math.max(c.width, c.height);
  const r = seededRandom(seed);
  for (let row = 0; row < rows; row++) {
    const offset = row % 2 ? 0.5 : 0;
    for (let col = -1; col <= cols; col++) {
      const x0 = (col + offset) * slabAcross * px;
      const y0 = row * slabAlong * px;
      const tint = (r() - 0.5) * 18;
      const warm = (r() - 0.5) * 8;
      ctx.fillStyle = `rgb(${base[0] + tint + warm},${base[1] + tint},${base[2] + tint - warm})`;
      ctx.fillRect(x0, y0, slabAcross * px, slabAlong * px);
      // Subtle mottling inside each slab
      ctx.save();
      ctx.beginPath();
      ctx.rect(x0, y0, slabAcross * px, slabAlong * px);
      ctx.clip();
      yield* speckle(ctx, size, size, 500, r, ['rgba(80,60,40,0.4)', 'rgba(255,240,220,0.4)'], 2.2);
      ctx.restore();
      yield; // the painting above pauses every 500 dots, so never within one slab
    }
  }
  // Joints
  ctx.strokeStyle = 'rgba(70,55,40,0.55)';
  ctx.lineWidth = 2;
  for (let row = 0; row <= rows; row++) {
    ctx.beginPath();
    ctx.moveTo(0, row * slabAlong * px);
    ctx.lineTo(size, row * slabAlong * px);
    ctx.stroke();
    const offset = row % 2 ? 0.5 : 0;
    for (let col = -1; col <= cols + 1; col++) {
      const x = (col + offset) * slabAcross * px;
      ctx.beginPath();
      ctx.moveTo(x, row * slabAlong * px);
      ctx.lineTo(x, (row + 1) * slabAlong * px);
      ctx.stroke();
    }
  }
  return finish(c, metresX, metresY);
}

/** Smooth cream plaster with faint weathering streaks. Tile 3 × 3 m. */
function* plasterTexture(seed: number, base: string, streak = 'rgba(120,100,70,0.05)'): Job<THREE.CanvasTexture> {
  const [c, ctx] = canvas(512, 512);
  const r = seededRandom(seed);
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, 512, 512);
  yield* speckle(ctx, 512, 512, 5000, r, ['rgba(0,0,0,0.25)', 'rgba(255,255,255,0.3)'], 1.2);
  for (let i = 0; i < 30; i++) {
    ctx.fillStyle = streak;
    ctx.fillRect(r() * 512, r() * 200, 2 + r() * 10, 60 + r() * 300);
  }
  return finish(c, 3, 3);
}

/** Charcoal vertical ribbed cladding (as on the reference's commercial façades). Tile 1.2 × 1.2 m. */
function claddingTexture() {
  const [c, ctx] = canvas(256, 256);
  ctx.fillStyle = '#4a4d52';
  ctx.fillRect(0, 0, 256, 256);
  for (let x = 0; x < 256; x += 16) {
    ctx.fillStyle = 'rgba(255,255,255,0.08)';
    ctx.fillRect(x, 0, 4, 256);
    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    ctx.fillRect(x + 11, 0, 3, 256);
  }
  return finish(c, 1.2, 1.2);
}

/** Grey stacked stone (reference: pier between storefronts). Tile 2 × 2 m. */
function* stoneTexture(): Job<THREE.CanvasTexture> {
  const [c, ctx] = canvas(512, 512);
  const r = seededRandom(23);
  ctx.fillStyle = '#6d6a66';
  ctx.fillRect(0, 0, 512, 512);
  let y = 0;
  while (y < 512) {
    const h = 14 + r() * 22;
    let x = -r() * 40;
    while (x < 512) {
      const w = 40 + r() * 90;
      const g = 95 + r() * 70;
      ctx.fillStyle = `rgb(${g + 6},${g + 2},${g - 4})`;
      ctx.fillRect(x + 2, y + 2, w - 4, h - 4);
      x += w;
    }
    y += h;
  }
  yield* speckle(ctx, 512, 512, 3000, r, ['rgba(0,0,0,0.4)', 'rgba(255,255,255,0.3)'], 1.5);
  return finish(c, 2, 2);
}

/** Terracotta brick (reference: far-right two-storey block). Tile 2 × 2 m. */
function brickTexture() {
  const [c, ctx] = canvas(512, 512);
  const r = seededRandom(31);
  ctx.fillStyle = '#c9a28a';
  ctx.fillRect(0, 0, 512, 512);
  const bh = 512 / 26;
  const bw = 512 / 9;
  for (let row = 0; row < 26; row++) {
    for (let col = -1; col < 10; col++) {
      const x = (col + (row % 2) * 0.5) * bw;
      const t = r() * 30;
      ctx.fillStyle = `rgb(${168 + t},${82 + t * 0.6},${58 + t * 0.4})`;
      ctx.fillRect(x + 1.5, row * bh + 1.5, bw - 3, bh - 3);
    }
  }
  return finish(c, 2, 2);
}

/** Pale concrete paving for the drainage channel strip and parking apron. Tile 2.4 × 2.4 m. */
function* concreteTexture(seed: number, base: string, joint = 1.2): Job<THREE.CanvasTexture> {
  const [c, ctx] = canvas(512, 512);
  const r = seededRandom(seed);
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, 512, 512);
  yield* speckle(ctx, 512, 512, 6000, r, ['rgba(0,0,0,0.3)', 'rgba(255,255,255,0.35)'], 1.3);
  ctx.strokeStyle = 'rgba(60,55,50,0.45)';
  ctx.lineWidth = 2;
  const step = (512 / 2.4) * joint;
  for (let p = 0; p <= 512; p += step) {
    ctx.beginPath(); ctx.moveTo(p, 0); ctx.lineTo(p, 512); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, p); ctx.lineTo(512, p); ctx.stroke();
  }
  return finish(c, 2.4, 2.4);
}

/** Cast-iron drain grate (slots). Mapped once per grate (no tiling). */
function grateTexture() {
  const [c, ctx] = canvas(128, 256);
  ctx.fillStyle = '#2b2a29';
  ctx.fillRect(0, 0, 128, 256);
  ctx.fillStyle = '#0b0b0b';
  for (let y = 14; y < 242; y += 18) ctx.fillRect(14, y, 100, 9);
  ctx.strokeStyle = '#4a4744';
  ctx.lineWidth = 6;
  ctx.strokeRect(3, 3, 122, 250);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/**
 * Leaf-cluster atlas (alpha): 2×2 cells of small pinnate leaves, used on crossed
 * cards to build irregular canopies (no spheres).
 */
function* leafAtlas(seed: number, palette: string[]): Job<THREE.CanvasTexture> {
  const size = 512;
  const [c, ctx] = canvas(size, size);
  const r = seededRandom(seed);
  ctx.clearRect(0, 0, size, size);
  for (let cell = 0; cell < 4; cell++) {
    const ox = (cell % 2) * 256;
    const oy = Math.floor(cell / 2) * 256;
    // Twigs
    ctx.strokeStyle = 'rgba(70,52,35,0.9)';
    ctx.lineWidth = 2;
    for (let k = 0; k < 4; k++) {
      ctx.beginPath();
      ctx.moveTo(ox + 128, oy + 250);
      ctx.quadraticCurveTo(ox + 60 + r() * 136, oy + 160, ox + 30 + r() * 196, oy + 30 + r() * 80);
      ctx.stroke();
    }
    // Leaves: many small ellipses in a ragged blob
    yield;
    const count = 420;
    for (let i = 0; i < count; i++) {
      const ang = r() * Math.PI * 2;
      const rad = Math.sqrt(r()) * 112 * (0.75 + 0.25 * Math.sin(ang * 3 + cell));
      const x = ox + 128 + Math.cos(ang) * rad;
      const y = oy + 120 + Math.sin(ang) * rad * 0.85;
      ctx.fillStyle = palette[Math.floor(r() * palette.length)];
      ctx.beginPath();
      ctx.ellipse(x, y, 5 + r() * 6, 2.6 + r() * 2.6, r() * Math.PI, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/** Pale grey-brown bark with vertical fissures and lichen patches (wraps around limbs). */
function barkTexture() {
  const [c, ctx] = canvas(256, 512);
  const r = seededRandom(87);
  ctx.fillStyle = '#9d8f7c';
  ctx.fillRect(0, 0, 256, 512);
  for (let i = 0; i < 70; i++) {
    const x = r() * 256;
    ctx.strokeStyle = r() > 0.5 ? 'rgba(70,58,45,0.55)' : 'rgba(190,180,165,0.4)';
    ctx.lineWidth = 1 + r() * 3;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    for (let y = 0; y <= 512; y += 32) ctx.lineTo(x + (r() - 0.5) * 10, y);
    ctx.stroke();
  }
  for (let i = 0; i < 40; i++) {
    ctx.fillStyle = `rgba(${150 + r() * 40},${150 + r() * 30},${120 + r() * 30},0.35)`;
    ctx.beginPath();
    ctx.ellipse(r() * 256, r() * 512, 6 + r() * 16, 10 + r() * 30, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(1, 3);
  return t;
}

/** Palm frond (alpha): a rachis with drooping leaflets. */
function frondTexture() {
  const [c, ctx] = canvas(512, 128);
  ctx.clearRect(0, 0, 512, 128);
  ctx.strokeStyle = '#6b7a3a';
  ctx.lineWidth = 4;
  ctx.beginPath(); ctx.moveTo(0, 64); ctx.quadraticCurveTo(256, 54, 512, 70); ctx.stroke();
  for (let x = 12; x < 500; x += 9) {
    const len = 56 * Math.sin((x / 512) * Math.PI) + 8;
    for (const dir of [-1, 1]) {
      ctx.strokeStyle = x % 3 ? '#4f7a2e' : '#5f8a35';
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.moveTo(x, 62);
      ctx.quadraticCurveTo(x + 10, 62 + dir * len * 0.6, x + 18, 62 + dir * len);
      ctx.stroke();
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Shop interior seen through glass: warm light, shelves, figures — never flat black. */
function storefrontTexture(seed: number) {
  const [c, ctx] = canvas(512, 256);
  const r = seededRandom(seed);
  const grad = ctx.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, '#f3d9a8');
  grad.addColorStop(0.5, '#b88e5c');
  grad.addColorStop(1, '#5b4430');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 256);
  // Ceiling lights
  for (let x = 30; x < 512; x += 70) {
    ctx.fillStyle = 'rgba(255,248,225,0.9)';
    ctx.fillRect(x, 14, 34, 5);
  }
  // Shelving and displays
  for (let i = 0; i < 9; i++) {
    const x = r() * 470;
    const h = 60 + r() * 110;
    ctx.fillStyle = `rgba(${60 + r() * 60},${45 + r() * 40},${35 + r() * 30},0.85)`;
    ctx.fillRect(x, 256 - h, 30 + r() * 50, h);
    for (let y = 256 - h + 10; y < 250; y += 22) {
      ctx.fillStyle = `hsla(${r() * 360},45%,60%,0.7)`;
      ctx.fillRect(x + 3, y, 26 + r() * 30, 8);
    }
  }
  // Mullions
  ctx.fillStyle = 'rgba(40,40,42,0.9)';
  for (let x = 0; x <= 512; x += 128) ctx.fillRect(x - 3, 0, 6, 256);
  // Reflection sheen
  const sheen = ctx.createLinearGradient(0, 0, 512, 256);
  sheen.addColorStop(0, 'rgba(255,255,255,0.18)');
  sheen.addColorStop(0.5, 'rgba(255,255,255,0)');
  sheen.addColorStop(1, 'rgba(255,255,255,0.08)');
  ctx.fillStyle = sheen;
  ctx.fillRect(0, 0, 512, 256);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/**
 * Residential / office window atlas (4 variants in a row): framed glass with sky
 * reflection, curtains or blinds, so windows read as glass rather than black holes.
 */
function windowAtlas() {
  const [c, ctx] = canvas(512, 256);
  const r = seededRandom(41);
  for (let i = 0; i < 4; i++) {
    const x0 = i * 128;
    const g = ctx.createLinearGradient(x0, 0, x0 + 128, 256);
    g.addColorStop(0, '#9fb3c2');
    g.addColorStop(0.45, '#4f5f6c');
    g.addColorStop(1, '#2d3338');
    ctx.fillStyle = g;
    ctx.fillRect(x0, 0, 128, 256);
    if (i === 1 || i === 3) {
      ctx.fillStyle = i === 1 ? 'rgba(232,220,196,0.85)' : 'rgba(205,190,165,0.7)';
      ctx.fillRect(x0 + 8, 8, 40 + r() * 20, 240);
    }
    if (i === 2) {
      ctx.fillStyle = 'rgba(220,214,200,0.55)';
      for (let y = 8; y < 120; y += 7) ctx.fillRect(x0 + 6, y, 116, 4);
    }
    ctx.fillStyle = '#e9e1d2';
    ctx.fillRect(x0, 0, 128, 6);
    ctx.fillRect(x0, 250, 128, 6);
    ctx.fillRect(x0, 0, 6, 256);
    ctx.fillRect(x0 + 122, 0, 6, 256);
    ctx.fillRect(x0 + 61, 0, 6, 256);
    ctx.fillRect(x0, 120, 128, 5);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Ground cover / planting bed: soil with low leafy plants. Tile 2 × 2 m. */
function* plantingTexture(): Job<THREE.CanvasTexture> {
  const [c, ctx] = canvas(512, 512);
  const r = seededRandom(57);
  ctx.fillStyle = '#5a4433';
  ctx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 2600; i++) {
    if (i % 500 === 499) yield;
    const hue = 80 + r() * 50;
    ctx.fillStyle = `hsl(${hue},${35 + r() * 30}%,${18 + r() * 22}%)`;
    ctx.beginPath();
    ctx.ellipse(r() * 512, r() * 512, 3 + r() * 7, 2 + r() * 3, r() * 3, 0, Math.PI * 2);
    ctx.fill();
  }
  return finish(c, 2, 2);
}

/** Lazily-built shared materials (one instance each for the whole scene). */
class StreetLifeMaterials {
  private cache = new Map<string, THREE.Material>();

  /** Set while `prepare` asks for one material: `get` then hands over its job instead of running it. */
  private asked: { key: string; job: Job<THREE.Material> } | null | undefined;

  private get<T extends THREE.Material>(key: string, make: () => T | Job<T>, ready?: (m: T) => void): T {
    const kept = this.cache.get(key) as T | undefined;
    if (kept) { ready?.(kept); return kept; } // told again: `prepare` fills the cache without it
    const made = make();
    const job = made instanceof THREE.Material ? null : made;
    if (this.asked !== undefined && job) { this.asked = { key, job }; return null as never; }
    const m = job ? atOnce(job) : (made as T);
    this.cache.set(key, m);
    ready?.(m);
    return m;
  }

  /** Makes the materials whose pictures take long to draw, with pauses. Whoever needs one sooner still gets it at once. */
  *prepare(): Job {
    for (const make of [this.asphalt, this.slabsLeft, this.slabsRight, this.channel, this.apron, this.planting, this.plasterCream, this.plasterWarm, this.plasterWhite,
      this.plasterGrey, this.pillar, this.stone, this.planterConcrete, this.leavesShade, this.leavesAcacia, this.leavesShrub, this.leavesTopiary]) {
      this.asked = null;
      make();
      const asked = this.asked as { key: string; job: Job<THREE.Material> } | null;
      this.asked = undefined;
      if (asked) {
        const m = yield* asked.job;
        if (this.cache.has(asked.key)) { (m as THREE.MeshStandardMaterial).map?.dispose(); m.dispose(); } // made by someone else meanwhile
        else this.cache.set(asked.key, m);
      }
      yield;
    }
  }

  asphalt = () => this.get('asphalt', function* () { return new THREE.MeshStandardMaterial({ map: yield* asphaltTexture(), roughness: 0.78, envMapIntensity: 0.45 }); }, wetWithRain);
  // Reference slabs ≈ 0.6 m across × 0.5 m along, staggered, warm sandstone tone.
  slabsLeft = () => this.get('slabsLeft', function* () { return new THREE.MeshStandardMaterial({ map: yield* slabTexture(3, [200, 176, 146], 0.6, 0.5), roughness: 0.85 }); });
  slabsRight = () => this.get('slabsRight', function* () { return new THREE.MeshStandardMaterial({ map: yield* slabTexture(5, [188, 166, 140], 0.6, 0.6), roughness: 0.88 }); });
  channel = () => this.get('channel', function* () { return new THREE.MeshStandardMaterial({ map: yield* concreteTexture(7, '#b9ab98', 0.6), roughness: 0.9 }); });
  apron = () => this.get('apron', function* () { return new THREE.MeshStandardMaterial({ map: yield* concreteTexture(9, '#a49a8e', 1.2), roughness: 0.92 }); });
  kerbStone = () => this.get('kerbStone', () => new THREE.MeshStandardMaterial({ color: '#b3a998', roughness: 0.8 }));
  edgeBand = () => this.get('edgeBand', () => new THREE.MeshStandardMaterial({ color: '#d8ccb6', roughness: 0.8 }));
  gutter = () => this.get('gutter', () => new THREE.MeshStandardMaterial({ color: '#4f4d4a', roughness: 0.95 }));
  kerbWhite = () => this.get('kerbWhite', () => new THREE.MeshStandardMaterial({ color: '#e8e4dc', roughness: 0.7 }));
  kerbBlack = () => this.get('kerbBlack', () => new THREE.MeshStandardMaterial({ color: '#242526', roughness: 0.7 }));
  roadPaint = () => this.get('roadPaint', () => new THREE.MeshStandardMaterial({ color: '#efeeea', roughness: 0.6 }));
  drainInner = () => this.get('drainInner', () => new THREE.MeshStandardMaterial({ color: '#6c655c', roughness: 0.95 }));
  grate = () => this.get('grate', () => new THREE.MeshStandardMaterial({ map: grateTexture(), roughness: 0.55, metalness: 0.6 }));
  plasterCream = () => this.get('plasterCream', function* () { return new THREE.MeshStandardMaterial({ map: yield* plasterTexture(13, '#e0d2b8'), roughness: 0.9 }); });
  plasterWarm = () => this.get('plasterWarm', function* () { return new THREE.MeshStandardMaterial({ map: yield* plasterTexture(17, '#d8c3a2'), roughness: 0.9 }); });
  plasterWhite = () => this.get('plasterWhite', function* () { return new THREE.MeshStandardMaterial({ map: yield* plasterTexture(19, '#ece6db'), roughness: 0.88 }); });
  plasterGrey = () => this.get('plasterGrey', function* () { return new THREE.MeshStandardMaterial({ map: yield* plasterTexture(21, '#c9c4bb'), roughness: 0.9 }); });
  pillar = () => this.get('pillar', function* () { return new THREE.MeshStandardMaterial({ map: yield* plasterTexture(29, '#d9ccb4'), roughness: 0.85 }); });
  cladding = () => this.get('cladding', () => new THREE.MeshStandardMaterial({ map: claddingTexture(), roughness: 0.6, metalness: 0.2 }));
  stone = () => this.get('stone', function* () { return new THREE.MeshStandardMaterial({ map: yield* stoneTexture(), roughness: 0.95 }); });
  brick = () => this.get('brick', () => new THREE.MeshStandardMaterial({ map: brickTexture(), roughness: 0.9 }));
  timber = () => this.get('timber', () => new THREE.MeshStandardMaterial({ color: '#9a6a43', roughness: 0.7 }));
  darkTrim = () => this.get('darkTrim', () => new THREE.MeshStandardMaterial({ color: '#2f3033', roughness: 0.5, metalness: 0.4 }));
  fenceMetal = () => this.get('fenceMetal', () => new THREE.MeshStandardMaterial({ color: '#1c1d1f', roughness: 0.45, metalness: 0.7 }));
  pole = () => this.get('pole', () => new THREE.MeshStandardMaterial({ color: '#b9bcbf', roughness: 0.45, metalness: 0.75 }));
  solarPanel = () =>
    this.get('solarPanel', () => new THREE.MeshStandardMaterial({ color: '#1d2a3c', roughness: 0.25, metalness: 0.6 }));
  lampHead = () => this.get('lampHead', () => new THREE.MeshStandardMaterial({ color: '#d7d9db', roughness: 0.4, metalness: 0.6 }));
  bark = () => this.get('bark', () => new THREE.MeshStandardMaterial({ map: barkTexture(), roughness: 0.95 }));
  palmTrunk = () => this.get('palmTrunk', () => new THREE.MeshStandardMaterial({ color: '#8d7b62', roughness: 0.95 }));
  leavesShade = () =>
    this.get('leavesShade', function* () {
      return new THREE.MeshStandardMaterial({
        map: yield* leafAtlas(61, ['#3f5f2a', '#4d6e2f', '#5d7d36', '#6f8c3e', '#2f4a22', '#8a9a4a']),
        alphaTest: 0.5,
        side: THREE.DoubleSide,
        roughness: 0.85,
      });
    }
    );
  leavesAcacia = () =>
    this.get('leavesAcacia', function* () {
      return new THREE.MeshStandardMaterial({
        map: yield* leafAtlas(67, ['#55702c', '#647f33', '#728d3a', '#4a6427', '#859c45']),
        alphaTest: 0.5,
        side: THREE.DoubleSide,
        roughness: 0.85,
      });
    }
    );
  leavesShrub = () =>
    this.get('leavesShrub', function* () {
      return new THREE.MeshStandardMaterial({
        map: yield* leafAtlas(71, ['#355a24', '#43692b', '#2b4a1e', '#507a32', '#6a8a3c', '#b26a3a']),
        alphaTest: 0.5,
        side: THREE.DoubleSide,
        roughness: 0.9,
      });
    }
    );
  leavesTopiary = () =>
    this.get('leavesTopiary', function* () {
      return new THREE.MeshStandardMaterial({
        map: yield* leafAtlas(73, ['#2d4f22', '#3a5f2a', '#24411c', '#46703a']),
        alphaTest: 0.5,
        side: THREE.DoubleSide,
        roughness: 0.9,
      });
    }
    );
  frond = () =>
    this.get('frond', () =>
      new THREE.MeshStandardMaterial({ map: frondTexture(), alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.8 })
    );
  planting = () => this.get('planting', function* () { return new THREE.MeshStandardMaterial({ map: yield* plantingTexture(), roughness: 1 }); });
  planterConcrete = () => this.get('planterConcrete', function* () { return new THREE.MeshStandardMaterial({ map: yield* plasterTexture(37, '#cfc6b8'), roughness: 0.92 }); });
  planterGrey = () => this.get('planterGrey', () => new THREE.MeshStandardMaterial({ color: '#8f8c87', roughness: 0.9 }));
  storefront = (variant: number) =>
    this.get(`storefront${variant}`, () =>
      new THREE.MeshStandardMaterial({ map: storefrontTexture(80 + variant), roughness: 0.15, metalness: 0.1, emissive: '#3a2a16', emissiveIntensity: 0.6 })
    );
  windows = () => this.get('windows', () => { const map = windowAtlas(); return new THREE.MeshStandardMaterial({ map, roughness: 0.12, metalness: 0.35, envMapIntensity: 1.25, emissive: '#ffb765', emissiveMap: map, emissiveIntensity: 0 }); }, (m) => glowAtNight(m, 0.8));
  signBand = () => this.get('signBand', () => new THREE.MeshStandardMaterial({ color: '#2a2b2e', roughness: 0.5 }));
}

export const streetMaterials = new StreetLifeMaterials();
