import * as THREE from 'three';
import { naijaBeats } from '../../gameplay/naijaBeats';
import { HOMES } from '../../gameplay/housing';

/**
 * What the roadside billboards show (owner, 22 Dec 2026): the game's own adverts, and the owner's own adverts.
 * No real company, brand or product is ever shown (CLAUDE.md: no invented or copied businesses).
 *
 * All adverts are painted into one texture (an atlas of 8 slots, 2 across, 4 down; each slot 2:1, like the boards), so
 * every billboard in view costs one texture and a few draw calls.
 *
 * The owner's adverts: image files in public/ads/, listed in public/ads/ads.json as
 *   { "ads": [ { "image": "my-ad.jpg", "title": "Optional name" } ] }
 * They take the first slots; the game's own adverts fill the rest. Use only images the owner made or has the rights to.
 */
export const AD_SLOTS = 8;
const COLS = 2, ROWS = 4, SW = 512, SH = 256;

interface Painted { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D; tex: THREE.CanvasTexture }
let atlas: Painted | null = null;
let ownerAds: HTMLImageElement[] = [];
let ownerLoad: Promise<void> | null = null;
let musicSig = '';

/** UV rectangle [u0, v0, u1, v1] of slot i in the atlas (v up, as three.js samples it). */
export function slotUV(i: number): [number, number, number, number] {
  const c = i % COLS, r = Math.floor(i / COLS);
  return [c / COLS, 1 - (r + 1) / ROWS, (c + 1) / COLS, 1 - r / ROWS];
}

function frame(ctx: CanvasRenderingContext2D, i: number) {
  const x = (i % COLS) * SW, y = Math.floor(i / COLS) * SH;
  ctx.save();
  ctx.beginPath(); ctx.rect(x, y, SW, SH); ctx.clip();
  ctx.translate(x, y);
  return () => ctx.restore();
}
function text(ctx: CanvasRenderingContext2D, s: string, x: number, y: number, font: string, colour: string, maxW = SW - 40) {
  ctx.font = font; ctx.fillStyle = colour;
  let t = s;
  while (ctx.measureText(t).width > maxW && t.length > 4) t = t.slice(0, -2);
  ctx.fillText(t === s ? s : t.trimEnd() + '…', x, y);
}
function backdrop(ctx: CanvasRenderingContext2D, a: string, b: string) {
  const g = ctx.createLinearGradient(0, 0, SW, SH);
  g.addColorStop(0, a); g.addColorStop(1, b);
  ctx.fillStyle = g; ctx.fillRect(0, 0, SW, SH);
  // green-white-green edge
  ctx.fillStyle = '#008751'; ctx.fillRect(0, SH - 14, SW / 3, 14); ctx.fillStyle = '#ffffff'; ctx.fillRect(SW / 3, SH - 14, SW / 3, 14); ctx.fillStyle = '#008751'; ctx.fillRect((2 * SW) / 3, SH - 14, SW / 3, 14);
}

/** The game's own adverts, painted in order into the slots left after the owner's adverts. */
const GAME_ADS: ((ctx: CanvasRenderingContext2D) => void)[] = [
  (ctx) => {
    const top = naijaBeats.topTrack();
    backdrop(ctx, '#042f1e', '#1a0b2e');
    ctx.textAlign = 'center';
    text(ctx, '#1 ON NAIJABEATS', SW / 2, 54, '900 34px system-ui, sans-serif', '#34d399');
    text(ctx, top ? top.title : 'New music every day', SW / 2, 120, '800 44px system-ui, sans-serif', '#ffffff');
    text(ctx, top ? top.artist : 'Open NaijaBeats on your phone', SW / 2, 168, '600 28px system-ui, sans-serif', '#cbd5e1');
    text(ctx, 'Listen on your phone · NaijaBeats', SW / 2, 214, '600 22px system-ui, sans-serif', '#94a3b8');
  },
  (ctx) => {
    backdrop(ctx, '#052e16', '#14532d');
    ctx.textAlign = 'left';
    text(ctx, 'NEED A RIDE?', 30, 70, '900 46px system-ui, sans-serif', '#ffffff');
    text(ctx, 'Open Rides on your phone.', 30, 122, '700 30px system-ui, sans-serif', '#bbf7d0');
    text(ctx, 'A driver comes to you. From ₦600.', 30, 168, '600 26px system-ui, sans-serif', '#dcfce7');
    text(ctx, '🚖', SW - 110, 150, '90px system-ui, sans-serif', '#ffffff', 120);
  },
  (ctx) => {
    const h = HOMES.no12;
    backdrop(ctx, '#3b0764', '#1e1b4b');
    ctx.textAlign = 'left';
    text(ctx, 'YOUR OWN HOUSE', 30, 66, '900 42px system-ui, sans-serif', '#ffffff');
    text(ctx, `${h.name}, ${h.address.replace(/^No\. 12, /, '')}`, 30, 112, '700 26px system-ui, sans-serif', '#e9d5ff');
    text(ctx, `Buy ₦${h.price.toLocaleString()} · rent ₦${h.weeklyRent.toLocaleString()} a week`, 30, 156, '700 26px system-ui, sans-serif', '#f5f3ff');
    text(ctx, 'See it in the Home app', 30, 204, '600 22px system-ui, sans-serif', '#c4b5fd');
  },
  (ctx) => {
    backdrop(ctx, '#0f172a', '#134e4a');
    ctx.textAlign = 'left';
    text(ctx, 'DRIVE YOUR OWN CAR', 30, 68, '900 40px system-ui, sans-serif', '#ffffff');
    text(ctx, 'Car Dealer on your phone', 30, 116, '700 28px system-ui, sans-serif', '#99f6e4');
    text(ctx, 'Buy it, park it, drive it home.', 30, 160, '600 26px system-ui, sans-serif', '#ccfbf1');
    text(ctx, '🚘', SW - 110, 150, '90px system-ui, sans-serif', '#ffffff', 120);
  },
  (ctx) => {
    backdrop(ctx, '#0c4a6e', '#082f49');
    ctx.textAlign = 'left';
    text(ctx, 'WORK TODAY.', 30, 70, '900 46px system-ui, sans-serif', '#ffffff');
    text(ctx, 'GET PAID TODAY.', 30, 122, '900 40px system-ui, sans-serif', '#7dd3fc');
    text(ctx, 'Find work in the Jobs app', 30, 172, '600 26px system-ui, sans-serif', '#e0f2fe');
    text(ctx, '💼', SW - 110, 150, '90px system-ui, sans-serif', '#ffffff', 120);
  },
  (ctx) => {
    backdrop(ctx, '#831843', '#4a044e');
    ctx.textAlign = 'left';
    text(ctx, 'LOOK SHARP.', 30, 70, '900 46px system-ui, sans-serif', '#ffffff');
    text(ctx, 'New clothes every week', 30, 120, '700 28px system-ui, sans-serif', '#fbcfe8');
    text(ctx, 'Clothes Shop · Wardrobe', 30, 166, '600 26px system-ui, sans-serif', '#fce7f3');
    text(ctx, '🛍️', SW - 110, 150, '90px system-ui, sans-serif', '#ffffff', 120);
  },
  (ctx) => {
    backdrop(ctx, '#7c2d12', '#431407');
    ctx.textAlign = 'left';
    text(ctx, "WHAT'S ON IN ABUJA", 30, 68, '900 38px system-ui, sans-serif', '#ffffff');
    text(ctx, 'Events and NaijaGist', 30, 116, '700 28px system-ui, sans-serif', '#fed7aa');
    text(ctx, 'on your phone, every day', 30, 160, '600 26px system-ui, sans-serif', '#ffedd5');
    text(ctx, '🗓️', SW - 110, 150, '90px system-ui, sans-serif', '#ffffff', 120);
  },
  (ctx) => {
    backdrop(ctx, '#064e3b', '#022c22');
    ctx.textAlign = 'left';
    text(ctx, 'GO ANYWHERE', 30, 70, '900 46px system-ui, sans-serif', '#ffffff');
    text(ctx, 'Tap the map. Tap Go.', 30, 122, '700 30px system-ui, sans-serif', '#a7f3d0');
    text(ctx, 'Locations on your phone', 30, 168, '600 26px system-ui, sans-serif', '#d1fae5');
    text(ctx, '📍', SW - 110, 150, '90px system-ui, sans-serif', '#ffffff', 120);
  },
];

function paintAll() {
  const a = atlas!;
  const { ctx } = a;
  let slot = 0;
  for (const img of ownerAds.slice(0, AD_SLOTS)) {
    const done = frame(ctx, slot++);
    ctx.fillStyle = '#000'; ctx.fillRect(0, 0, SW, SH);
    // cover the slot, centred
    const k = Math.max(SW / img.naturalWidth, SH / img.naturalHeight), w = img.naturalWidth * k, h = img.naturalHeight * k;
    ctx.drawImage(img, (SW - w) / 2, (SH - h) / 2, w, h);
    done();
  }
  for (let g = 0; slot < AD_SLOTS; g++, slot++) {
    const done = frame(ctx, slot);
    ctx.textBaseline = 'alphabetic';
    GAME_ADS[g % GAME_ADS.length](ctx);
    done();
  }
  a.tex.needsUpdate = true;
}

/** The shared advert texture (painted on first use; the owner's images join when loaded). */
export function adAtlas(): THREE.CanvasTexture {
  if (!atlas) {
    const canvas = document.createElement('canvas');
    canvas.width = COLS * SW; canvas.height = ROWS * SH;
    const ctx = canvas.getContext('2d')!;
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    tex.userData.shared = true;
    atlas = { canvas, ctx, tex };
    paintAll();
    ownerLoad ??= loadOwnerAds().then(() => { if (ownerAds.length) paintAll(); });
  }
  return atlas.tex;
}

/** Repaint when the music chart's number one changes (call now and then). */
export function refreshAds() {
  if (!atlas) return;
  const top = naijaBeats.topTrack();
  const sig = top ? `${top.id}|${top.title}|${top.artist}` : '';
  if (sig !== musicSig) { musicSig = sig; paintAll(); }
}

async function loadOwnerAds() {
  try {
    const res = await fetch('/ads/ads.json', { cache: 'no-cache' });
    if (!res.ok) return;
    const list = (await res.json()) as { ads?: { image: string }[] };
    const imgs = await Promise.all((list.ads ?? []).slice(0, AD_SLOTS).map((a) => new Promise<HTMLImageElement | null>((ok) => {
      const img = new Image();
      img.onload = () => ok(img); img.onerror = () => ok(null);
      img.src = `/ads/${a.image.replace(/^\/+/, '')}`;
    })));
    ownerAds = imgs.filter((i): i is HTMLImageElement => !!i);
  } catch { /* no owner adverts: the game's own fill every slot */ }
}
