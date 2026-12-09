import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { useFrame, useThree } from '@react-three/fiber';
import { buildMassing, classify, emptyMesh, offsetRing, orient, signedArea, ARCHETYPE_NAMES, type KitBuilding, type Massing, type MeshArrays, type XZ } from './geo/buildingKit';
import licences from './geo/textures/LICENCES.json';
import { DETAIL, buildNearDetail, emptyDetail } from './geo/buildingDetail';
import { FAMILIES, familyAllowed, familyOpeningsGlsl } from './geo/familyPresets';
import { assembleGlbFacade, parseGlb, type GlbFacadeReport } from './geo/glbFacade';
import { emptySimple, type SimpleMesh } from './geo/meshOps';
import glbUrl from './geo/models/niger-life-building-001.glb?url';
import { DOORS } from './geo/variation';

import { markShadowsDirty, markShadowsDirtySoon } from './geo/shadowDirty';
import { rec } from './geo/frameRecorder';
import type { TerrainGrid } from './geo/siteFns';

/**
 * GEO-3B.2 styled buildings for the geographic grey-box (dev viewer only).
 * Near the camera, buildings with near detail show real geometry (buildingDetail.ts): openings,
 * frames, glass, doors, shopfronts. Beyond about 90 m the shader facade takes over (windows, floor
 * divisions, storefronts drawn in the shader, same rules), cross-faded by a per-pixel dither. Walls
 * and roofs are merged meshes; the long-span box profile fades out with distance. Textures: the 12 CC0 sets of
 * the style kit in texture arrays (one sampler each for colour, normal, roughness).
 * Evidence mode recolours every part by truth level.
 */
const urls = import.meta.glob('./geo/textures/*.webp', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;
const IDS = (licences as { textures: { id: string }[] }).textures.map((t) => t.id);

async function loadArray(kind: 'diff' | 'nor' | 'rough', size: number, srgb: boolean, anisotropy = 4) {
  const data = new Uint8Array(size * size * 4 * IDS.length);
  const means: THREE.Vector3[] = [];
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  // Decode every layer in parallel and off the main thread (was one image at a time: ~11 s).
  const bitmaps = await Promise.all(IDS.map(async (id) => createImageBitmap(await (await fetch(urls[`./geo/textures/${id}_${kind}.webp`])).blob())));
  for (const [layer] of IDS.entries()) {
    const img = bitmaps[layer];
    ctx.clearRect(0, 0, size, size);
    ctx.drawImage(img, 0, 0, size, size);
    img.close();
    const px = ctx.getImageData(0, 0, size, size).data;
    data.set(px, layer * size * size * 4);
    // Mean colour in linear light, so the shader can normalise each texture to the kit colour.
    let r = 0, g = 0, b = 0;
    const lin = (v: number) => Math.pow(v / 255, 2.2);
    for (let k = 0; k < px.length; k += 64) { r += lin(px[k]); g += lin(px[k + 1]); b += lin(px[k + 2]); }
    const n = px.length / 64;
    means.push(new THREE.Vector3(r / n, g / n, b / n));
  }
  const tex = new THREE.DataArrayTexture(data, size, size, IDS.length);
  tex.format = THREE.RGBAFormat;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = anisotropy; // 4x for colour keeps grazing street-level walls sharp; less elsewhere (Intel cost)
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.needsUpdate = true;
  return { tex, means };
}

type FacadeArrayEntry = { tex: THREE.DataArrayTexture; means: THREE.Vector3[] };
type FacadeArrays = { alb: FacadeArrayEntry; nor: FacadeArrayEntry; rgh: FacadeArrayEntry };
let sharedFacadeArrays: Promise<FacadeArrays> | null = null;
/** Static procedural facade DataArrayTextures (~19.2 MB total), loaded once and shared across all tiles. */
function getFacadeArrays(): Promise<FacadeArrays> {
  sharedFacadeArrays ??= Promise.all([
    loadArray('diff', 512, true, 4),
    loadArray('nor', 512, false, 2),
    loadArray('rough', 256, false, 1),
  ]).then(([alb, nor, rgh]) => {
    for (const { tex } of [alb, nor, rgh]) tex.userData.shared = true;
    return { alb, nor, rgh };
  }).catch((err) => {
    sharedFacadeArrays = null;
    throw err;
  });
  return sharedFacadeArrays;
}

// Level of detail is a per-cell switch with hysteresis (StyledBuildings): near geometry within
// NEAR_ON of the camera, the shader facade beyond NEAR_OFF. The far walls of near cells are removed
// in the vertex shader (KIT_CELLS), so no material needs `discard` and every surface keeps the
// GPU's early depth test (important on Intel graphics).
const LOD_GLSL = '';

const COMMON = /* glsl */ `
uniform sampler2DArray uAlb; uniform sampler2DArray uNor; uniform sampler2DArray uRgh;
uniform sampler2D uLayerInfo; uniform float uEvidence; uniform float uTexReady;
// uLayerInfo texel (layer, 0): mean colour (rgb, linear) and real-world tile size in metres (a).
vec4 layerInfo(float layer) { return texelFetch(uLayerInfo, ivec2(int(layer + 0.5), 0), 0); }
varying vec2 vKUv; varying vec2 vKUv2; flat varying vec4 vP1; flat varying vec4 vP2; flat varying vec3 vTint; flat varying vec3 vTrim; varying vec4 vTanV; varying vec3 vKN; varying vec3 vKWorld;
vec3 kAlb; float kRough; float kMetal; vec3 kTn;
float kDist; // camera distance of this pixel (m): beyond 150 m textures are already mip-averaged
const vec3 EV_EST = vec3(0.79, 0.60, 0.18), EV_TYP = vec3(0.23, 0.51, 0.77), EV_ART = vec3(0.55, 0.36, 0.96), EV_UNK = vec3(0.86, 0.15, 0.15);
const vec3 LUMA = vec3(0.2126, 0.7152, 0.0722);
${LOD_GLSL}
float boxAA(vec2 p, vec2 lo, vec2 hi) {
  vec2 w = fwidth(p) * 0.7 + 1e-4;
  vec2 a = smoothstep(lo - w, lo + w, p) * (1.0 - smoothstep(hi - w, hi + w, p));
  return a.x * a.y;
}
float hash1(float n) { return fract(sin(n) * 43758.5453); }
float hash2(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p), u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash2(i), hash2(i + vec2(1.0, 0.0)), u.x), mix(hash2(i + vec2(0.0, 1.0)), hash2(i + vec2(1.0, 1.0)), u.x), u.y);
}
float fbm(vec2 p) { return 0.5 * vnoise(p) + 0.3 * vnoise(p * 2.03 + 7.1) + 0.2 * vnoise(p * 4.01 + 3.7); }
/** Fades fine detail out once it is smaller than about a pixel (no shimmer at distance). */
float detailFade(float sizeM, vec2 coord) { return 1.0 - smoothstep(sizeM * 0.25, sizeM, max(fwidth(coord.x), fwidth(coord.y))); }
// Anti-tiling: a second, rotated and offset colour sample blended in by a low-frequency noise,
// so a repeat is never visible across a wall. Real-world tile size per layer.
const mat2 ROT = mat2(0.8, -0.6, 0.6, 0.8);
void texSurface(float layer, vec2 coordM, float albStrength, float norStrength) {
  if (uTexReady < 0.5 || kDist > 150.0) return; // far: the texture's mean colour is the tint itself
  vec4 info = layerInfo(layer);
  vec2 uv = coordM / info.a;
  vec3 a = texture(uAlb, vec3(uv, layer)).rgb;
  vec3 alb = a;
  if (kDist < 40.0) {
    vec2 uvB = ROT * uv + vec2(0.37, 0.71);
    float blend = smoothstep(0.35, 0.65, vnoise(coordM * 0.23 + layer * 3.1));
    alb = mix(a, texture(uAlb, vec3(uvB, layer)).rgb, blend);
  }
  alb /= max(info.rgb, vec3(0.02));
  kAlb *= mix(vec3(1.0), alb, albStrength);
  // Relief (normal) and roughness maps only within 60 m, where their detail is visible.
  if (kDist < 60.0) {
    vec3 n = texture(uNor, vec3(uv, layer)).xyz * 2.0 - 1.0;
    kTn = normalize(vec3(n.xy * norStrength, 1.0));
    kRough = texture(uRgh, vec3(uv, layer)).r;
  } else kRough = 0.7;
}
`;

const FAM = familyOpeningsGlsl();
/** Door colours (variation.ts DOORS, linear), indexed by p1.z / 4; same table as the near geometry. */
const DOOR_GLSL = DOORS.map((d, i) => `if (abs(dI - ${i}.0) < 0.5) doorC = vec3(${d.linear.map((x) => x.toFixed(4)).join(', ')});`).join('\n');
const WALL_FRAG = /* glsl */ `
void kitShade0() {
  float u = vKUv.x, v = vKUv.y;
  // p1.w packs the window style and the design family (buildingKit packStyle).
  float fam = floor(vP1.w / 4.0 + 0.01);
  // p1.z packs the ground-floor type and the door colour (buildingKit packGround).
  float dI = floor(vP1.z / 4.0 + 0.01);
  float sH = vP1.x, nS = vP1.y, gType = vP1.z - 4.0 * dI, wStyle = vP1.w - 4.0 * fam;
  float segL = vP2.x, plinth = vP2.y, flags = vP2.w;
  float wl = floor(vP2.z / 16.0), pl = floor(mod(vP2.z, 16.0)), seed = fract(vP2.z);
  float sI = floor(seed * 1000.0 + 0.5); // per-building integer seed, as in buildingDetail.ts
  float fFront = mod(flags, 2.0), fShop = mod(floor(flags / 2.0), 2.0), fPh = mod(floor(flags / 4.0), 2.0), fEave = mod(floor(flags / 8.0), 2.0);
  float fGeo = mod(floor(flags / 16.0), 2.0), fConc = mod(floor(flags / 32.0), 2.0), fSign = mod(floor(flags / 64.0), 2.0), fShut = mod(floor(flags / 128.0), 2.0);
  vec2 tw = vec2(vKUv2.x, v); // continuous around the building (or projected per face), metres
  // Design-family pieces carry a full per-face projection (horizontal faces too).
  if (mod(floor(flags / 256.0), 2.0) > 0.5) tw = vKUv2;
  kTn = vec3(0.0, 0.0, 1.0); kRough = 0.9; kMetal = 0.0;
  kAlb = vTint;
  if (fPh > 0.5) {
    // UNKNOWN height: striped placeholder volume, never styled as a real building.
    float s = step(0.5, fract((u + v) / 1.6));
    kAlb = mix(vec3(0.62, 0.17, 0.15), vec3(0.88, 0.85, 0.80), s);
    kRough = 1.0;
    if (uEvidence > 0.5) kAlb = mix(EV_UNK, vec3(1.0), s * 0.8);
    return;
  }
  if (fConc > 0.5) {
    // Granite-chip finish (terrazzo-like), common for Abuja steps, sills and coping (TYPICAL).
    texSurface(7.0, tw, 0.8, 0.5);
    kRough = clamp(kRough, 0.55, 0.85);
    kAlb *= 0.94 + 0.08 * vnoise(tw * 0.8 + seed * 9.0);
    if (uEvidence > 0.5) { kAlb = EV_TYP; kRough = 1.0; kTn = vec3(0.0, 0.0, 1.0); }
    return;
  }
  if (fSign > 0.5) {
    // Generic sign panel: painted metal, no text or logo.
    kRough = 0.45; kMetal = 0.1;
    kAlb *= 0.95 + 0.05 * vnoise(tw * 3.0);
    if (uEvidence > 0.5) { kAlb = EV_TYP; kRough = 1.0; kMetal = 0.0; }
    return;
  }
  if (fShut > 0.5) {
    // Roller shutter: galvanised slats every 9 cm.
    float rib = fract(v / 0.09);
    kTn = normalize(vec3(0.0, (rib - 0.5) * 1.2 * detailFade(0.09, tw), 1.0));
    if (uTexReady > 0.5) kAlb *= 0.85 + 0.3 * texture(uAlb, vec3(tw / 2.0, 4.0)).g / max(layerInfo(4.0).g, 0.02);
    kRough = 0.55; kMetal = 0.3;
    if (uEvidence > 0.5) { kAlb = EV_TYP; kRough = 1.0; kMetal = 0.0; kTn = vec3(0.0, 0.0, 1.0); }
    return;
  }
  bool painted = wl < 7.5;
  // Painted render: smooth emulsion, so the plaster grain is kept subtle; tiles keep their pattern.
  texSurface(wl, tw, painted ? 0.55 : 0.85, painted ? 0.55 : 0.7);
  kRough = painted ? clamp(0.78 + 0.2 * kRough, 0.78, 0.97) : clamp(kRough, 0.45, 0.9);
  // Large-scale variation: uneven repainting and sun fading (2–3 m patches).
  kAlb *= 0.94 + 0.12 * vnoise(tw * 0.35 + seed * 17.0);
  float eaveV = plinth + nS * sH;
  if (v < plinth) {
    kAlb = pl > 6.5 ? vec3(0.56, 0.54, 0.52) : vec3(0.40, 0.29, 0.25);
    texSurface(pl, tw, 1.0, 0.9);
    kRough = clamp(kRough, 0.55, 0.95);
  }
  if (fGeo < 0.5) {
    // Plinth capping and floor bands are real geometry on near-detail buildings; painted here.
    float cap = boxAA(vec2(0.5, v), vec2(0.0, plinth - 0.05), vec2(1.0, plinth + 0.01));
    kAlb = mix(kAlb, vec3(0.80, 0.78, 0.74), cap * 0.8);
    kTn = normalize(mix(kTn, vec3(0.0, 0.75, 0.66), cap));
    kAlb *= 1.0 - 0.25 * boxAA(vec2(0.5, v), vec2(0.0, plinth - 0.09), vec2(1.0, plinth - 0.05));
  }
  float vv = v - plinth;
  float si = floor(vv / sH);
  float sv = vv - si * sH;
  float opening = 0.0;
  float wallMask = 1.0; // 1 on plain wall, 0 on openings (weathering only applies to wall)
  if (fGeo < 0.5 && si > 0.5 && si < nS) {
    // Floor slab edge: a 0.16 m band, slightly proud (lit top, shaded lower edge).
    float band = boxAA(vec2(0.5, sv), vec2(0.0, -0.02), vec2(1.0, 0.16));
    kAlb = mix(kAlb, kAlb * 0.9, band);
    float bTop = boxAA(vec2(0.5, sv), vec2(0.0, 0.13), vec2(1.0, 0.16));
    kTn = normalize(mix(kTn, vec3(0.0, 0.7, 0.71), bTop));
    kAlb *= 1.0 - 0.12 * boxAA(vec2(0.5, sv), vec2(0.0, -0.06), vec2(1.0, -0.02));
  }
  // Openings (painted) only where the wall has no real openings: the far version of every
  // building, and buildings without near detail. Rules identical to openingsFor().
  if (fGeo < 0.5 && si >= 0.0 && si < nS && segL > 1.6) {
    float bayT = wStyle < 0.5 ? 3.0 : (wStyle < 1.5 ? 3.3 : 1.5);
    ${FAM.bay}
    float nb = max(1.0, floor(segL / bayT));
    float bw = segL / nb;
    float bi = clamp(floor(u / bw), 0.0, nb - 1.0);
    float bu = u - (bi + 0.5) * bw;
    vec2 q = vec2(bu, sv);
    bool ground = si < 0.5;
    bool middleFront = ground && fFront > 0.5 && abs(bi - floor(nb * 0.5)) < 0.5;
    float hw = 0.6, sill = 0.9, head = min(2.1, sH - 0.45), kindO = 0.0; // 0 window, 1 door, 2 shop, 3 glazing, 4 entrance
    if (wStyle > 0.5 && wStyle < 1.5) { hw = 0.75; sill = 0.85; head = min(2.4, sH - 0.4); }
    if (wStyle > 1.5) { hw = bw * 0.5 - 0.04; sill = 1.0; head = sH - 0.7; kindO = 3.0; if (mod(bi, 3.0) > 1.5) hw = 0.0; }
    ${FAM.win}
    if (ground && gType > 1.5) { hw = bw * 0.5 - 0.03; sill = 0.15; head = sH - 0.55; kindO = middleFront ? 4.0 : 3.0; }
    else if (ground && gType > 0.5 && fShop > 0.5) { hw = bw * 0.5 - 0.22; sill = 0.3; head = min(3.0, sH - 0.65); kindO = middleFront ? 4.0 : 2.0; }
    else if (middleFront) { hw = wStyle > 0.5 ? 0.8 : 0.5; sill = 0.0; head = min(2.2, sH - 0.3); kindO = 1.0; ${FAM.door} }
    if (kindO < 0.5 && !ground && fFront > 0.5 && abs(bi - floor(nb * 0.5)) < 0.5) { ${FAM.upper} }
    if (kindO > 3.5) sill = 0.0;
    float frameW = kindO > 2.5 && kindO < 3.5 ? 0.04 : (kindO > 0.5 && kindO < 1.5 ? 0.07 : (kindO > 1.5 ? 0.06 : 0.05));
    float outer = boxAA(q, vec2(-hw, sill), vec2(hw, head));
    float inner = boxAA(q, vec2(-hw + frameW, sill + frameW), vec2(hw - frameW, head - frameW));
    // Reveal: the opening is set into the wall, so the lintel and one jamb throw a soft shadow.
    float reveal = (boxAA(q, vec2(-hw - 0.09, sill), vec2(hw + 0.09, head + 0.09)) - outer) * step(0.001, hw);
    kAlb *= 1.0 - 0.18 * reveal;
    opening = outer;
    wallMask = 1.0 - clamp(outer + reveal, 0.0, 1.0);
    // Mullion caps over the narrow piers between neighbouring glazed bays (as the near version).
    if (kindO > 2.5 && kindO < 4.5 && hw > 0.0 && abs(bu) > hw - 0.03 && sv > sill - 0.02 && sv < head + 0.02) {
      float nbr = bu > 0.0 ? bi + 1.0 : bi - 1.0;
      bool open = nbr >= 0.0 && nbr < nb && (ground || mod(nbr, 3.0) < 1.5);
      if (open) { kAlb = vTrim; kRough = 0.45; wallMask = 0.0; opening = 1.0; }
    }
    if (outer > 0.001) {
      float fine = detailFade(0.05, q);
      // Frame bevel: a proud aluminium/steel section, lit on its outer face.
      float dx = hw - abs(q.x), dyT = head - q.y, dyB = q.y - sill;
      float dEdge = min(dx, min(dyT, dyB));
      vec2 outDir = dEdge == dx ? vec2(sign(q.x), 0.0) : (dEdge == dyT ? vec2(0.0, 1.0) : vec2(0.0, -1.0));
      float t = clamp(dEdge / frameW, 0.0, 1.0);
      vec3 frameN = normalize(vec3(outDir * (0.5 - t) * 1.4 * fine, 1.0));
      vec3 frameC = vTrim * (0.95 + 0.1 * (1.0 - t));
      // Glass over a dim interior; reflections from the environment (low roughness, Fresnel).
      float hgt = clamp((sv - sill) / max(head - sill, 0.1), 0.0, 1.0);
      vec3 interior = vec3(0.035, 0.034, 0.033) * (0.8 + 0.4 * hgt);
      vec3 fill = interior;
      vec3 fillN = vec3(0.0, 0.0, 1.0);
      float fillRough = 0.04;
      if (kindO > 2.5 && kindO < 3.5) fill = ground ? vec3(0.13, 0.12, 0.11) : vec3(0.05);
      if (kindO < 0.5) {
        // Sliding sashes: centre meeting rails (2 × 35 mm, as the near geometry).
        float rail = boxAA(q, vec2(-0.035, sill), vec2(0.035, head));
        fill = mix(fill, vTrim, rail);
        // Burglar bars on ground-floor house windows: drawn when resolvable, otherwise their
        // average cover (about 17 %), so the far version matches the near geometry.
        if (ground && wStyle < 0.5) {
          float fade = detailFade(0.03, q);
          float pitch = (2.0 * hw - 0.06) / max(2.0, floor((2.0 * hw - 0.06) / 0.13));
          float bx = abs(fract((bu + hw - 0.03) / pitch + 0.5) - 0.5) * pitch;
          float bar = 1.0 - smoothstep(0.006, 0.009, bx);
          float rowH = head - sill;
          float flats = 0.0;
          for (int k = 0; k < 3; k++) { float fr = k == 0 ? 0.12 : (k == 1 ? 0.5 : 0.88); flats = max(flats, boxAA(q, vec2(-hw, sill + rowH * fr - 0.015), vec2(hw, sill + rowH * fr + 0.015))); }
          float cover = mix(0.17, max(bar, flats), fade);
          fill = mix(fill, vec3(0.012), cover * 0.95);
          fillRough = mix(fillRough, 0.5, cover);
        }
        // Lintel shadow on the glass (the frame sits back in the reveal).
        fill *= 1.0 - 0.45 * (1.0 - smoothstep(0.0, 0.2, head - frameW - sv));
      }
      if (kindO > 0.5 && kindO < 1.5) {
        // Painted steel door (dark bronze, as the near geometry): one or two leaves with raised
        // panels and a handle.
        vec3 doorC = vec3(0.045, 0.028, 0.018);
        ${DOOR_GLSL}
        float leaves = hw > 0.6 ? 2.0 : 1.0;
        float lw = (2.0 * (hw - frameW)) / leaves;
        float lx = q.x + hw - frameW;
        float li = floor(lx / lw);
        float px = lx - li * lw - lw * 0.5;
        vec2 pq = vec2(px, q.y);
        float pIn = boxAA(pq, vec2(-lw * 0.5 + 0.1, 1.15), vec2(lw * 0.5 - 0.1, head - frameW - 0.14)) + boxAA(pq, vec2(-lw * 0.5 + 0.1, 0.25), vec2(lw * 0.5 - 0.1, 0.95));
        fill = doorC * (1.0 + 0.3 * pIn);
        float seam = leaves > 1.5 ? 1.0 - smoothstep(0.004, 0.012, abs(lx - lw)) : 0.0;
        fill *= 1.0 - 0.6 * seam;
        float handleSide = (leaves > 1.5 && li > 0.5) ? -1.0 : 1.0;
        float handle = boxAA(pq, vec2(handleSide * (lw * 0.5 - 0.08) - 0.02, 1.0), vec2(handleSide * (lw * 0.5 - 0.08) + 0.02, 1.14));
        fill = mix(fill, vec3(0.55, 0.54, 0.5), handle);
        fillRough = mix(0.42, 0.3, handle);
      }
      if (kindO > 1.5 && kindO < 2.5) {
        // Shopfront (as the near geometry): lit interior with shelving, mullions about every
        // 1.3 m, transom at 2.1 m, deterministic roller shutters.
        fill = vec3(0.13, 0.12, 0.11) * (0.85 + 0.3 * step(0.5, fract((q.y - sill) / 0.6)));
        float innerW = 2.0 * hw - 0.12;
        float nP = max(1.0, floor(innerW / 1.3 + 0.5));
        float pw = innerW / nP;
        float lx = q.x + hw - 0.06;
        float mull = 1.0 - smoothstep(0.02, 0.03, abs(fract(lx / pw + 0.5) - 0.5) * pw);
        float tr = head - sill > 2.5 ? boxAA(q, vec2(-hw, sill + 2.1), vec2(hw, sill + 2.15)) : 0.0;
        fill = mix(fill, vTrim, max(mull, tr));
        bool shut = mod(bi * 7.0 + sI, 3.0) < 0.5;
        float level = 0.2 + 0.8 * fract((bi + 1.0) * 0.618 + sI * 0.013);
        float shutter = shut ? head - (head - sill) * level : head + 1.0;
        if (sv > shutter) {
          float rib = fract(sv / 0.09);
          fill = vec3(0.55, 0.57, 0.58) * (0.9 + 0.1 * rib);
          fillN = normalize(vec3(0.0, (rib - 0.5) * 1.2 * detailFade(0.09, q), 1.0));
          fillRough = 0.55;
        }
        fill = mix(fill, vec3(0.18, 0.18, 0.19), boxAA(q, vec2(-hw, head - 0.22), vec2(hw, head)));
      }
      if (kindO > 3.5) {
        // Recessed entrance: a shaded lobby with a glazed screen and doors set back 1.2 m.
        fill = vec3(0.06, 0.058, 0.055) * (0.7 + 0.5 * hgt);
        float dw = max(0.9, min(1.8, 2.0 * hw - 0.72));
        float door = boxAA(q, vec2(-dw * 0.5, sill), vec2(dw * 0.5, sill + min(2.3, head - sill - 0.3)));
        fill = mix(fill, vTrim * 0.6, (door - boxAA(q, vec2(-dw * 0.5 + 0.05, sill), vec2(dw * 0.5 - 0.05, sill + min(2.3, head - sill - 0.3) - 0.05))) * 0.8);
      }
      vec3 framedC = mix(frameC, fill, inner);
      kAlb = mix(kAlb, framedC, outer);
      kRough = mix(kRough, mix(0.45, fillRough, inner), outer);
      kTn = normalize(mix(kTn, mix(frameN, fillN, inner), outer));
      if (kindO < 0.5) {
        // Precast sill (granite, as the near geometry): lit top, shadow line beneath.
        float sillM = boxAA(q, vec2(-hw - 0.06, sill - 0.07), vec2(hw + 0.06, sill));
        kAlb = mix(kAlb, vec3(0.69, 0.66, 0.58), sillM);
        kTn = normalize(mix(kTn, vec3(0.0, 0.8, 0.6), sillM * boxAA(q, vec2(-hw - 0.06, sill - 0.02), vec2(hw + 0.06, sill))));
        kAlb *= 1.0 - 0.3 * boxAA(q, vec2(-hw - 0.06, sill - 0.11), vec2(hw + 0.06, sill - 0.07));
        wallMask *= 1.0 - sillM;
        // Rain streaks below the sill, faint.
        float streak = (1.0 - smoothstep(0.0, 0.9, sill - 0.07 - sv)) * step(sv, sill - 0.07) * step(abs(q.x), hw);
        if (kDist < 150.0) kAlb *= 1.0 - 0.10 * streak * vnoise(vec2(q.x * 7.0 + bi, 0.0));
      }
    }
  }
  // Ambient occlusion and weathering on the plain wall (cheap, no extra passes):
  // under the eaves, at inside corners, and laterite splash staining near the ground.
  if (fEave > 0.5) kAlb *= 1.0 - 0.22 * (1.0 - smoothstep(0.0, 0.8, eaveV - v));
  float e = min(u, segL - u);
  kAlb *= 0.9 + 0.1 * smoothstep(0.0, 0.5, e);
  float splashH = kDist < 150.0 ? 0.35 + 0.3 * vnoise(vec2(tw.x * 0.9, 1.3)) : 0.5;
  float splash = (1.0 - smoothstep(0.0, splashH, v)) * wallMask;
  kAlb = mix(kAlb, kAlb * vec3(0.80, 0.66, 0.54), splash * 0.55);
  kAlb *= 0.80 + 0.20 * smoothstep(-0.2, 0.6, v);
  if (uEvidence > 0.5) {
    kAlb = mix(EV_EST * (si > 0.5 && fract(vv / sH) < 0.05 ? 0.75 : 1.0), EV_TYP, clamp(opening, 0.0, 1.0));
    kRough = 1.0; kTn = vec3(0.0, 0.0, 1.0); kMetal = 0.0;
  }
}
void kitShade() {
  kitShade0();
  // Design-family elements (flag 256) are ARTISTIC in the Evidence view.
  if (uEvidence > 0.5 && mod(floor(vP2.w / 256.0), 2.0) > 0.5) { kAlb = EV_ART; kRough = 1.0; kTn = vec3(0.0, 0.0, 1.0); kMetal = 0.0; }
}
`;

/**
 * Lightweight trim shader (A/B against WALL_FRAG): architectural trim is flat-coloured stone,
 * render or metal in small pieces, so it needs neither the window/door painting, the normal and
 * roughness maps, the anti-tiling second sample, nor the splash and eave shading of the facade.
 * One colour texture sample at the same real-world scale and strength, one low-frequency tint
 * variation, the same lighting model, shadows, reflections and Evidence colours.
 */
const TRIM_FRAG = /* glsl */ `
void kitShade() {
  float flags = vP2.w;
  float wl = floor(vP2.z / 16.0), seed = fract(vP2.z);
  bool art = mod(floor(flags / 256.0), 2.0) > 0.5;
  bool granite = mod(floor(flags / 32.0), 2.0) > 0.5, sign = mod(floor(flags / 64.0), 2.0) > 0.5;
  // Same texture coordinates as the facade shader: full projection for family pieces.
  vec2 tw = art ? vKUv2 : vec2(vKUv2.x, vKUv.y);
  kTn = vec3(0.0, 0.0, 1.0); kMetal = sign ? 0.1 : 0.0;
  kAlb = vTint;
  float layer = granite ? 7.0 : wl;
  if (!sign && uTexReady > 0.5 && kDist < 150.0) {
    vec4 info = layerInfo(layer);
    vec3 a = texture(uAlb, vec3(tw / info.a, layer)).rgb / max(info.rgb, vec3(0.02));
    kAlb *= mix(vec3(1.0), a, granite ? 0.8 : (layer < 7.5 ? 0.55 : 0.85));
  }
  kAlb *= 0.94 + 0.12 * vnoise(tw * 0.35 + seed * 17.0);
  kRough = sign ? 0.45 : (granite ? 0.7 : (layer < 7.5 ? 0.88 : 0.7));
  if (uEvidence > 0.5) { kAlb = art ? EV_ART : (granite || sign ? EV_TYP : EV_EST); kRough = 1.0; kMetal = 0.0; }
}
`;

const ROOF_FRAG = /* glsl */ `
void kitShade() {
  float kind = vP1.x, ph = vP1.z;
  vec2 uv = vKUv;
  kTn = vec3(0.0, 0.0, 1.0); kRough = 0.9; kMetal = 0.0;
  kAlb = vTint;
  float rMat = vP1.w; // 0 long-span box profile, 1 stone-coated tile, 2 standing seam (variation.ts)
  if (kind < 0.5 && rMat > 0.5) {
    // Stone-coated steel tile (ARTISTIC): courses 0.37 m down the slope, each lit on its nose and
    // shadowed under the next; granular coating (matt), a little colour variation per tile.
    // Standing seam: flat pans with narrow raised seams every 0.45 m.
    vec3 t = mix(vec3(dot(vTint, LUMA)), vTint, 0.82);
    float fade = detailFade(0.05, uv);
    if (rMat < 1.5) {
      float row = floor(uv.y / 0.37), fy = fract(uv.y / 0.37);
      float col = floor(uv.x / 0.37 + 0.5 * mod(row, 2.0)), fx = fract(uv.x / 0.37 + 0.5 * mod(row, 2.0));
      float bump = sin(fx * 3.14159);
      kTn = normalize(vec3(cos(fx * 3.14159) * 0.5 * fade, (fy < 0.2 ? -1.2 : 0.25) * fade, 1.0));
      kAlb = t * (0.88 + 0.12 * bump) * (1.0 - 0.3 * (1.0 - smoothstep(0.0, 0.2, fy)) * fade) * (0.92 + 0.16 * hash2(vec2(row, col)));
      kRough = 0.8; kMetal = 0.0;
    } else {
      float x = fract(uv.x / 0.45) * 0.45;
      float seam = boxAA(vec2(x, 0.5), vec2(0.0, 0.0), vec2(0.03, 1.0));
      kTn = normalize(vec3((boxAA(vec2(x, 0.5), vec2(0.0, 0.0), vec2(0.012, 1.0)) - boxAA(vec2(x, 0.5), vec2(0.018, 0.0), vec2(0.03, 1.0))) * 0.9 * fade, 0.0, 1.0));
      kAlb = t * (1.0 + 0.1 * seam * fade);
      kRough = 0.38; kMetal = 0.25;
    }
    float dust = (kDist < 150.0 ? fbm(uv * vec2(0.6, 0.25)) : 0.5);
    kAlb = mix(kAlb, vec3(0.55, 0.48, 0.40), 0.08 * dust);
    if (!gl_FrontFacing) { kAlb = t * 0.5; kRough = 0.85; kMetal = 0.0; kTn = vec3(0.0, 0.0, 1.0); }
  } else if (kind < 0.5) {
    // Long-span box profile: trapezoidal ribs every 0.25 m running down the slope (ESTIMATED
    // profile), as normal-map shading; it fades out when a rib is under a few pixels.
    float P = 0.25, x = fract(uv.x / P) * P;
    float fade = detailFade(0.05, uv);
    float up = boxAA(vec2(x, 0.5), vec2(0.15, 0.0), vec2(0.18, 1.0));
    float dn = boxAA(vec2(x, 0.5), vec2(0.22, 0.0), vec2(0.25, 1.0));
    float topR = boxAA(vec2(x, 0.5), vec2(0.18, 0.0), vec2(0.22, 1.0));
    kTn = normalize(vec3((dn - up) * 0.9 * fade, 0.0, 1.0));
    // Sun-faded paint: slightly desaturated and lighter on the rib tops; Harmattan dust settles
    // in the pans; grime towards the eave where water runs off.
    vec3 t = mix(vec3(dot(vTint, LUMA)), vTint, 0.82);
    float mottle = uTexReady > 0.5 && kDist < 150.0 ? texture(uAlb, vec3(uv / 2.5, 5.0)).g / max(layerInfo(5.0).g, 0.02) : 1.0;
    kAlb = t * mix(1.0, mottle, 0.18) * (1.0 + 0.08 * topR * fade) * (1.0 - 0.06 * (up + dn) * fade);
    float dust = (kDist < 150.0 ? fbm(uv * vec2(0.6, 0.25)) : 0.5) * (1.0 - topR * fade);
    kAlb = mix(kAlb, vec3(0.55, 0.48, 0.40), 0.10 * dust);
    kAlb *= 0.93 + 0.07 * smoothstep(0.0, 1.5, uv.y);
    kRough = 0.42 + 0.2 * dust; kMetal = 0.2;
    if (!gl_FrontFacing) {
      // Underside of the overhang (soffit): shaded, matt.
      kAlb = t * 0.5; kRough = 0.85; kMetal = 0.0; kTn = vec3(0.0, 0.0, 1.0);
    }
  } else if (kind < 1.5) {
    kAlb = vTint;
    texSurface(10.0, uv, 0.9, 0.7);
    kAlb *= 0.92 + 0.12 * (kDist < 150.0 ? fbm(uv * 0.2) : 0.5);
    kRough = clamp(kRough, 0.75, 0.97);
  } else if (kind < 2.5) {
    // Fascia board: lit top edge, drip line along the bottom.
    vec3 t = mix(vec3(dot(vTint, LUMA)), vTint, 0.82);
    kAlb = t * 0.9;
    float top = boxAA(vec2(0.5, uv.y), vec2(0.0, -0.04), vec2(1.0, 0.0));
    float drip = boxAA(vec2(0.5, uv.y), vec2(0.0, -0.22), vec2(1.0, -0.19));
    kTn = normalize(mix(vec3(0.0, 0.0, 1.0), vec3(0.0, 0.7, 0.7), top));
    kAlb *= (1.0 + 0.1 * top) * (1.0 - 0.35 * drip);
    kRough = 0.55; kMetal = 0.1;
    if (!gl_FrontFacing) kAlb *= 0.5;
  } else if (kind < 3.5) {
    kAlb = vec3(0.78, 0.76, 0.72);
    texSurface(2.0, uv, 0.8, 0.6);
    kRough = clamp(kRough, 0.7, 0.95);
  }
  if (kind > 4.5 && kind < 5.5) {
    // Soffit ceiling boards under the eaves (TYPICAL), 0.6 m wide, shaded by the overhang.
    float joint = 1.0 - smoothstep(0.006, 0.014, abs(fract(uv.x / 0.6) - 0.5) * 0.6 - 0.29);
    kAlb = vec3(0.80, 0.78, 0.73) * (1.0 - 0.25 * joint * detailFade(0.02, uv));
    kRough = 0.85; kMetal = 0.0; kTn = vec3(0.0, 0.0, 1.0);
  } else if (kind > 5.5) {
    // Ridge and hip caps: the same sheet, a touch darker where the cap overlaps.
    kAlb = mix(vec3(dot(vTint, LUMA)), vTint, 0.82) * 0.88;
    kRough = 0.45; kMetal = 0.2;
  }
  if (ph > 0.5 || (kind > 3.5 && kind < 4.5)) {
    float s = step(0.5, fract((uv.x + uv.y) / 1.6));
    kAlb = mix(vec3(0.62, 0.17, 0.15), vec3(0.88, 0.85, 0.80), s); kTn = vec3(0.0, 0.0, 1.0); kRough = 1.0; kMetal = 0.0;
    if (uEvidence > 0.5) kAlb = mix(EV_UNK, vec3(1.0), s * 0.8);
    return;
  }
  // Roof form and colour are ARTISTIC.
  if (uEvidence > 0.5) { kAlb = EV_ART * (kind < 0.5 ? 1.0 : 0.8); kRough = 1.0; kTn = vec3(0.0, 0.0, 1.0); kMetal = 0.0; }
}
`;

type Uniforms = Record<string, THREE.IUniform>;

function kitMaterial(frag: string, key: string, uniforms: Uniforms, side: THREE.Side, farCull = false) {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.9, metalness: 0, side });
  m.userData.uniforms = uniforms;
  if (farCull) m.defines = { KIT_CELLS: '' };
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>
attribute vec2 aKUv; attribute vec2 aKUv2; attribute vec4 aP1; attribute vec4 aP2; attribute vec3 aTint; attribute vec3 aTrim; attribute vec4 aTan;
varying vec2 vKUv; varying vec2 vKUv2; flat varying vec4 vP1; flat varying vec4 vP2; flat varying vec3 vTint; flat varying vec3 vTrim; varying vec4 vTanV; varying vec3 vKN; varying vec3 vKWorld;
#ifdef KIT_CELLS
attribute float aCell; uniform sampler2D uNearCells;
#endif`)
      .replace('#include <project_vertex>', `#include <project_vertex>
#ifdef KIT_CELLS
// This building's cell shows its near-detail geometry: drop the far facade (outside the clip volume).
// Cell 0 is reserved: never culled (geometries without aCell read 0).
if (texelFetch(uNearCells, ivec2(int(aCell + 0.5), 0), 0).r > 0.5) gl_Position = vec4(0.0, 0.0, 2.0, 1.0);
#endif`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
vKUv = aKUv; vKUv2 = aKUv2; vP1 = aP1; vP2 = aP2;
// Kit colours are sRGB hex values; lighting works in linear light.
vTint = pow(aTint, vec3(2.2)); vTrim = pow(aTrim, vec3(2.2));
vTanV = vec4(normalize((modelViewMatrix * vec4(aTan.xyz, 0.0)).xyz), aTan.w);
vKN = normalize(normalMatrix * objectNormal);
vKWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\n${COMMON}\n${frag}`)
      .replace('#include <map_fragment>', 'kDist = distance(cameraPosition, vKWorld);\nkitShade();\ndiffuseColor.rgb = kAlb;')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = kRough;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = kMetal;')
      .replace('#include <normal_fragment_maps>', `{
  vec3 T = normalize(vTanV.xyz); T = normalize(T - normal * dot(normal, T));
  vec3 B = cross(normal, T) * vTanV.w;
  normal = normalize(mat3(T, B, normal) * kTn);
}`);
  };
  m.customProgramCacheKey = () => key;
  return m;
}

/** Glass output: the body (diffuse) is transparent while the reflection keeps full strength. */
function glassMaterial(m: THREE.MeshStandardMaterial) {
  // Physically sensible thin glass: premultiplied output with ONE / ONE_MINUS_SRC_ALPHA blending,
  // reflections from the environment map and the sun; no extra render pass.
  m.onBeforeCompile = (s) => {
    s.fragmentShader = s.fragmentShader.replace('#include <opaque_fragment>', 'gl_FragColor = vec4(totalDiffuse * diffuseColor.a + totalSpecular + totalEmissiveRadiance, diffuseColor.a);');
  };
  m.customProgramCacheKey = () => 'kit-glass';
  return m;
}

function toGeometry(a: MeshArrays) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(a.position, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(a.normal, 3));
  g.setAttribute('aKUv', new THREE.Float32BufferAttribute(a.uv, 2));
  g.setAttribute('aKUv2', new THREE.Float32BufferAttribute(a.uv2, 2));
  g.setAttribute('aTan', new THREE.Float32BufferAttribute(a.tangent, 4));
  g.setAttribute('aP1', new THREE.Float32BufferAttribute(a.p1, 4));
  g.setAttribute('aP2', new THREE.Float32BufferAttribute(a.p2, 4));
  g.setAttribute('aTint', new THREE.Float32BufferAttribute(a.tint, 3));
  g.setAttribute('aTrim', new THREE.Float32BufferAttribute(a.trim, 3));
  g.setIndex(a.index);
  g.computeBoundingSphere();
  return g;
}


function simpleGeometry(a: SimpleMesh) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(a.position, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(a.normal, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(a.color, 3));
  g.setIndex(a.index);
  g.computeBoundingSphere();
  return g;
}

/** Building assembled from the reference GLB's modules (the boutique), instead of the kit massing. */
const isGlbBuilding = (b: KitBuilding) => {
  if (b.design !== 'boutique' || b.height == null) return false;
  const c = classify(b);
  return familyAllowed(FAMILIES.boutique, c.archetype, c.storefront);
};
/** Boutique detail switch (m from its footprint): full GLB modules within GLB_NEAR, a light version beyond GLB_FAR. */
const GLB_NEAR = 140, GLB_FAR = 160;

/** Append one kit mesh to another (index offset). */
function appendMesh(dst: MeshArrays, src: MeshArrays) {
  const off = dst.position.length / 3;
  for (const k of ['position', 'normal', 'uv', 'uv2', 'tangent', 'p1', 'p2', 'tint', 'trim'] as const) for (const v of src[k]) dst[k].push(v);
  for (const i of src.index) dst.index.push(i + off);
}

/** A cell switches to near detail within NEAR_ON (m) and back beyond NEAR_OFF (hysteresis, no flicker). */
export const NEAR_DETAIL_DISTANCE = DETAIL.nearDistance;
const NEAR_ON = NEAR_DETAIL_DISTANCE, NEAR_OFF = NEAR_DETAIL_DISTANCE + 7;

export interface StyledBuildingsProps {
  buildings: (KitBuilding & { footprintStatus: string })[];
  ids: number[];
  /** Buildings that get near-camera geometry (windows, doors, trim). UNKNOWN heights never do. */
  detailIds: number[];
  groundY: (x: number, z: number) => number;
  roadDistance: (mid: XZ, outwardNormal: XZ) => number;
  /** All footprints, so preset cameras never stand inside a building. */
  obstacles: XZ[][];
  show: boolean;
  evidence: boolean;
  /** false = always the shader facade (for before/after comparison). */
  nearDetail: boolean;
  renderLabel: (key: string, text: string, position: [number, number, number]) => React.ReactNode;
  /** Terrain grid and road centrelines, passed to the near-detail worker (same site functions). */
  terrain: TerrainGrid;
  roads: { points: XZ[] }[];
  /** GEO-3A road surface layers and the matching point test (ground-level detail stays off them). */
  roadLayers: Record<string, { pos: number[]; idx: number[] }>;
  onRoadSurface: (x: number, z: number) => boolean;
}

/** Camera presets for screenshots: window.__geoLook(osmId, 'street' | 'overhead') and ('all', 'overview'). */
const norm2 = (v: XZ): XZ => { const l = Math.hypot(v[0], v[1]) || 1; return [v[0] / l, v[1] / l]; };

function insideAny(p: XZ, rings: XZ[][], margin: number) {
  for (const f of rings) {
    let inside = false;
    for (let i = 0, j = f.length - 1; i < f.length; j = i++) {
      const [xi, zi] = f[i], [xj, zj] = f[j];
      if (zi > p[1] !== zj > p[1] && p[0] < ((xj - xi) * (p[1] - zi)) / (zj - zi) + xi) inside = !inside;
      const dx = xj - xi, dz = zj - zi;
      const u = Math.max(0, Math.min(1, ((p[0] - xi) * dx + (p[1] - zi) * dz) / (dx * dx + dz * dz || 1)));
      if (Math.hypot(p[0] - xi - u * dx, p[1] - zi - u * dz) < margin) return true;
    }
    if (inside) return true;
  }
  return false;
}

function useLookHook(items: { b: KitBuilding; m: Massing }[], groundY: (x: number, z: number) => number, roadDistance: StyledBuildingsProps['roadDistance'], obstacles: XZ[][]) {
  const { camera } = useThree();
  const controls = useThree((s) => s.controls) as unknown as { target: THREE.Vector3; update: () => void } | null;
  useEffect(() => {
    const look = (id: number | 'all', mode: string) => {
      let pos: THREE.Vector3, target: THREE.Vector3;
      if (id === 'all') {
        const pts = items.flatMap((i) => i.b.footprint);
        const cx = pts.reduce((a, p) => a + p[0], 0) / pts.length, cz = pts.reduce((a, p) => a + p[1], 0) / pts.length;
        const gy = groundY(cx, cz);
        target = new THREE.Vector3(cx, gy, cz);
        pos = mode === 'top' ? new THREE.Vector3(cx, gy + 260, cz + 0.01) : new THREE.Vector3(cx - 90, gy + 110, cz + 120);
      } else {
        const it = items.find((i) => i.b.osmId === id);
        if (!it) return;
        const f = signedArea(it.b.footprint) >= 0 ? it.b.footprint : [...it.b.footprint].reverse();
        const i = it.m.frontEdge, a = f[i], b = f[(i + 1) % f.length];
        const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
        const d: XZ = [(b[0] - a[0]) / L, (b[1] - a[1]) / L];
        const n: XZ = [d[1], -d[0]];
        const mid: XZ = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
        const cx = f.reduce((s, p) => s + p[0], 0) / f.length, cz = f.reduce((s, p) => s + p[1], 0) / f.length;
        const rd = Math.min(30, roadDistance(mid, n));
        if (mode === 'street') {
          // Eye 1.7 m above the ground, standing in front of the road-facing wall (on the road or
          // the far sidewalk) for a 3/4 view: the first candidate that is clear of every footprint.
          let px = mid[0] + n[0] * Math.max(rd, 9), pz = mid[1] + n[1] * Math.max(rd, 9);
          search: for (const back of [rd + 2, rd + 5, rd, rd + 8, 12, 16, 20]) {
            for (const side of [0.45, -0.45, 0.3, -0.3, 0.6, -0.6, 0]) {
              const x = mid[0] + n[0] * back + d[0] * L * side, z = mid[1] + n[1] * back + d[1] * L * side;
              if (back >= 6 && !insideAny([x, z], obstacles, 2)) { px = x; pz = z; break search; }
            }
          }
          pos = new THREE.Vector3(px, groundY(px, pz) + 1.7, pz);
          target = new THREE.Vector3(mid[0] - d[0] * L * 0.1, it.m.floor0 + Math.min(it.m.top * 0.5, 6), mid[1] - d[1] * L * 0.1);
        } else if (mode.startsWith('dist:')) {
          // LOD check: eye 1.7 m at a given distance (m) from the front wall, looking at the building.
          const dist = Number(mode.slice(5));
          const dir = norm2([n[0] + d[0] * 0.35, n[1] + d[1] * 0.35]);
          const px = mid[0] + dir[0] * dist, pz = mid[1] + dir[1] * dist;
          pos = new THREE.Vector3(px, groundY(px, pz) + 1.7, pz);
          target = new THREE.Vector3(mid[0], it.m.floor0 + 2.0, mid[1]);
        } else if (mode === 'detail') {
          // Oblique look at the window next to the door, 2.4 m from the wall: shows reveal depth.
          const px = mid[0] + n[0] * 2.4 + d[0] * 0.8, pz = mid[1] + n[1] * 2.4 + d[1] * 0.8;
          pos = new THREE.Vector3(px, groundY(px, pz) + 1.7, pz);
          target = new THREE.Vector3(mid[0] + d[0] * 3.2, it.m.floor0 + 1.8, mid[1] + d[1] * 3.2);
        } else if (mode === 'threequarter') {
          // Three-quarter exterior from beyond one end of the front wall, eye 2 m.
          const px = mid[0] + n[0] * 13 + d[0] * (L * 0.5 + 7), pz = mid[1] + n[1] * 13 + d[1] * (L * 0.5 + 7);
          pos = new THREE.Vector3(px, groundY(px, pz) + 2.0, pz);
          target = new THREE.Vector3(cx, it.m.floor0 + 2.2, cz);
        } else if (mode === 'close') {
          // Close-up for material review: 6 m in front of the middle of the road-facing wall (where
          // the door or a shopfront is), eye 1.7 m, slightly to one side, looking at 1.8 m.
          const px = mid[0] + n[0] * 6 + d[0] * 2.5, pz = mid[1] + n[1] * 6 + d[1] * 2.5;
          pos = new THREE.Vector3(px, groundY(px, pz) + 1.7, pz);
          target = new THREE.Vector3(mid[0] - d[0] * 0.5, it.m.floor0 + 1.9, mid[1] - d[1] * 0.5);
        } else {
          const size = Math.sqrt(Math.abs(signedArea(f)));
          const px = cx + n[0] * (size * 0.9 + 18) + d[0] * size * 0.5, pz = cz + n[1] * (size * 0.9 + 18) + d[1] * size * 0.5;
          pos = new THREE.Vector3(px, it.m.floor0 + it.m.top + size * 0.7 + 14, pz);
          target = new THREE.Vector3(cx, it.m.floor0 + it.m.top * 0.4, cz);
        }
      }
      camera.position.copy(pos);
      camera.lookAt(target);
      if (controls) { controls.target.copy(target); controls.update(); }
    };
    ((import.meta.env?.DEV ? window : {}) as unknown as { __geoLook: typeof look }).__geoLook = look;
  }, [camera, controls, items, groundY, roadDistance, obstacles]);
}

/** Near-detail cells: buildings grouped on a 60 m grid; each built cell is 4 merged draw calls. */
const CELL = 60;
/** Far-wall chunks (m): each uses the dithered material only while the near/far band crosses it. */
const CHUNK = 240;
/**
 * Always-visible trim (family bands, cornices, pilasters, canopies, balconies) in 120 m chunks:
 * off-screen chunks are frustum-culled, and chunks beyond TRIM_OFF are hidden, where their thin
 * pieces are sub-pixel slivers that cost Intel GPUs heavily for a pixel or two of detail (measured:
 * the single district-wide trim mesh cost ~6 fps at the plaza and boutique views).
 */
const TRIM_CHUNK = 120, TRIM_ON = 160, TRIM_OFF = 175;
/** Thin family pieces (bands, pilasters, fins): 2–3 px tall beyond this, where the far facade paints the bands. */
const THIN_ON = 85, THIN_OFF = 95;
/** Most built cells kept in memory; the furthest unneeded ones are freed first. */
const MAX_CELLS = 18;
type CellState = {
  key: string; index: number; near: boolean; ids: number[]; min: XZ; max: XZ; state: 'none' | 'pending' | 'ready';
  group: THREE.Group | null; triangles: number; lastNeeded: number; buildMs: number;
};
function fromPacked(p: Record<string, Float32Array | Uint32Array>, kit: boolean) {
  const g = new THREE.BufferGeometry();
  if (kit) {
    const sizes: Record<string, number> = { position: 3, normal: 3, uv: 2, uv2: 2, tangent: 4, p1: 4, p2: 4, tint: 3, trim: 3 };
    const names: Record<string, string> = { position: 'position', normal: 'normal', uv: 'aKUv', uv2: 'aKUv2', tangent: 'aTan', p1: 'aP1', p2: 'aP2', tint: 'aTint', trim: 'aTrim' };
    for (const [k, n] of Object.entries(sizes)) g.setAttribute(names[k], new THREE.BufferAttribute(p[k] as Float32Array, n));
  } else {
    g.setAttribute('position', new THREE.BufferAttribute(p.position as Float32Array, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(p.normal as Float32Array, 3));
    g.setAttribute('color', new THREE.BufferAttribute(p.color as Float32Array, 3));
  }
  g.setIndex(new THREE.BufferAttribute(p.index as Uint32Array, 1));
  g.computeBoundingSphere();
  return g;
}

// Module-level cache for base wuse-2 static building geometry so crossing Estate Link <-> Wuse II is zero-stall.
type BaseBuiltCache = {
  shared: boolean;
  items: { b: StyledBuildingsProps['buildings'][number]; m: ReturnType<typeof buildMassing>; isDetail: boolean; isGlb: boolean; cx: number; cz: number }[];
  lines: THREE.BufferGeometry;
  contact: THREE.BufferGeometry;
  cells: Map<string, CellState>;
  loadMs: number;
  walls: THREE.BufferGeometry;
  roofs: THREE.BufferGeometry;
  trimChunks: { min: XZ; max: XZ; geometry: THREE.BufferGeometry; near: boolean; on: number; off: number; name: string }[];
  farChunks: { min: XZ; max: XZ; geometry: THREE.BufferGeometry }[];
  triangles: { walls: number; wallsFar: number; trim: number; roofs: number };
};
let cachedBaseWuse2Built: BaseBuiltCache | null = null;

function createBuildingUniforms() {
  const d = new Float32Array(16 * 4);
  (licences as { textures: { realWorldSizeMm: number[] }[] }).textures.forEach((t, i) => {
    d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = 1;
    d[i * 4 + 3] = t.realWorldSizeMm[0] / 1000;
  });
  const layerInfo = new THREE.DataTexture(d, 16, 1, THREE.RGBAFormat, THREE.FloatType);
  layerInfo.needsUpdate = true;
  const nearCells = new THREE.DataTexture(new Uint8Array(256 * 4), 256, 1, THREE.RGBAFormat, THREE.UnsignedByteType);
  nearCells.needsUpdate = true;
  return {
    uAlb: { value: null as THREE.Texture | null },
    uNor: { value: null as THREE.Texture | null },
    uRgh: { value: null as THREE.Texture | null },
    uLayerInfo: { value: layerInfo },
    uEvidence: { value: 0 },
    uTexReady: { value: 0 },
    uNearCells: { value: nearCells },
  };
}

function createBuildingMaterials(uniforms: ReturnType<typeof createBuildingUniforms>) {
  const glass = new THREE.MeshStandardMaterial({ color: '#2a363c', vertexColors: true, roughness: 0.04, metalness: 0, transparent: true, opacity: 0.3, depthWrite: false, envMapIntensity: 1.25 });
  glass.blending = THREE.CustomBlending;
  glass.blendSrc = THREE.OneFactor;
  glass.blendDst = THREE.OneMinusSrcAlphaFactor;
  return {
    wall: kitMaterial(WALL_FRAG, 'kit-wall', uniforms, THREE.FrontSide, true),
    trimLite: kitMaterial(TRIM_FRAG, 'kit-trim-lite', uniforms, THREE.FrontSide),
    roof: kitMaterial(ROOF_FRAG, 'kit-roof', uniforms, THREE.DoubleSide),
    metal: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.4, metalness: 0.35 }),
    glass: glassMaterial(glass),
    interior: new THREE.MeshBasicMaterial({ vertexColors: true }),
    evidenceTypical: new THREE.MeshBasicMaterial({ color: '#3b82c4' }),
    evidenceArtistic: new THREE.MeshBasicMaterial({ color: '#8c5cf5' }),
    contact: new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
  };
}

type ShaderBundle = {
  uniforms: ReturnType<typeof createBuildingUniforms>;
  materials: ReturnType<typeof createBuildingMaterials>;
  compiled: boolean;
  texturesBound: boolean;
};
let cachedBaseWuse2Shaders: ShaderBundle | null = null;
function getBaseWuse2Shaders(): ShaderBundle {
  if (!cachedBaseWuse2Shaders) {
    const uniforms = createBuildingUniforms();
    uniforms.uLayerInfo.value.userData.shared = true;
    uniforms.uNearCells.value.userData.shared = true;
    const materials = createBuildingMaterials(uniforms);
    for (const m of Object.values(materials)) m.userData.shared = true;
    cachedBaseWuse2Shaders = { uniforms, materials, compiled: false, texturesBound: false };
  }
  return cachedBaseWuse2Shaders;
}

const nextFrameYield = () => new Promise<void>((r) => setTimeout(r, 16));

let prewarmBuildingsPromise: Promise<void> | null = null;
/**
 * Builds base Wuse II styled building geometry in 35-building frame slices and compiles its
 * wall/roof shaders asynchronously ahead of Gate T so crossing into Wuse II has zero stall.
 */
export function prewarmWuse2BuildingsAsync(opts: {
  buildings: StyledBuildingsProps['buildings'];
  ids: number[];
  detailIds: number[];
  groundY: (x: number, z: number) => number;
  roadDistance: StyledBuildingsProps['roadDistance'];
  onRoadSurface: StyledBuildingsProps['onRoadSurface'];
  gl?: THREE.WebGLRenderer;
  camera?: THREE.Camera;
  warmScene?: THREE.Scene;
}): Promise<void> {
  if (prewarmBuildingsPromise) return prewarmBuildingsPromise;
  prewarmBuildingsPromise = (async () => {
    // 1. Kick off off-thread facade texture array decode immediately
    const texPromise = getFacadeArrays().catch(() => null);
    // 2. Build building geometry in 35-building batches across frames
    if (!cachedBaseWuse2Built) {
      const { buildings, ids, detailIds, groundY, roadDistance, onRoadSurface } = opts;
      const byId = new Map(buildings.map((b) => [b.osmId, b]));
      const detailSet = new Set(detailIds);
      const walls = emptyMesh(), roofs = emptyMesh();
      const trimChunks = new Map<string, { arrays: MeshArrays; thin: MeshArrays; min: XZ; max: XZ }>();
      const farChunks = new Map<string, { arrays: MeshArrays; cells: number[]; min: XZ; max: XZ }>();
      const cellIndex = new Map<string, number>();
      const opt = { groundY, roadDistance, onRoadSurface };
      const tri = (a: { index: number[] }) => a.index.length / 3;
      const t0 = performance.now();
      const items: BaseBuiltCache['items'] = [];
      for (let i = 0; i < ids.length; i++) {
        const b = byId.get(ids[i]);
        if (!b) continue;
        const isGlb = isGlbBuilding(b);
        const isDetail = detailSet.has(b.osmId) && b.height != null && !isGlb;
        const f0 = b.footprint;
        const ccx = f0.reduce((s2, p) => s2 + p[0], 0) / f0.length, ccz = f0.reduce((s2, p) => s2 + p[1], 0) / f0.length;
        const ck = `${Math.floor(ccx / CHUNK)},${Math.floor(ccz / CHUNK)}`;
        let chunk = farChunks.get(ck);
        if (isDetail && !chunk) { chunk = { arrays: emptyMesh(), cells: [], min: [Infinity, Infinity], max: [-Infinity, -Infinity] }; farChunks.set(ck, chunk); }
        const cellKey = `${Math.floor(ccx / CELL)},${Math.floor(ccz / CELL)}`;
        if (isDetail && !cellIndex.has(cellKey)) cellIndex.set(cellKey, cellIndex.size);
        const v0 = isDetail ? chunk!.arrays.position.length / 3 : 0;
        if (isDetail && chunk) for (const [x, z] of f0) { chunk.min = [Math.min(chunk.min[0], x), Math.min(chunk.min[1], z)]; chunk.max = [Math.max(chunk.max[0], x), Math.max(chunk.max[1], z)]; }
        const m = isGlb ? buildMassing(b, opt, emptyMesh(), emptyMesh()) : buildMassing(b, opt, isDetail ? chunk!.arrays : walls, roofs);
        if (isDetail) for (let k = v0; k < chunk!.arrays.position.length / 3; k++) chunk!.cells.push(cellIndex.get(cellKey)!);
        if (isDetail) {
          const d = emptyDetail();
          buildNearDetail(b, m, opt, d, { near: false, always: true });
          if (d.trim.index.length || d.trimThin.index.length) {
            const tk = `${Math.floor(ccx / TRIM_CHUNK)},${Math.floor(ccz / TRIM_CHUNK)}`;
            let tc = trimChunks.get(tk);
            if (!tc) { tc = { arrays: emptyMesh(), thin: emptyMesh(), min: [Infinity, Infinity], max: [-Infinity, -Infinity] }; trimChunks.set(tk, tc); }
            appendMesh(tc.arrays, d.trim);
            appendMesh(tc.thin, d.trimThin);
            for (const [x, z] of f0) { tc.min = [Math.min(tc.min[0], x), Math.min(tc.min[1], z)]; tc.max = [Math.max(tc.max[0], x), Math.max(tc.max[1], z)]; }
          }
          appendMesh(roofs, d.roofs);
        }
        items.push({ b, m, isDetail, isGlb, cx: ccx, cz: ccz });
        if ((i + 1) % 35 === 0) await nextFrameYield();
      }
      const loadMs = performance.now() - t0;
      const cells = new Map<string, CellState>();
      for (const it of items) {
        if (!it.isDetail) continue;
        const key = `${Math.floor(it.cx / CELL)},${Math.floor(it.cz / CELL)}`;
        let c = cells.get(key);
        if (!c) { c = { key, index: cellIndex.get(key)!, near: false, ids: [], min: [Infinity, Infinity], max: [-Infinity, -Infinity], state: 'none', group: null, triangles: 0, lastNeeded: 0, buildMs: 0 }; cells.set(key, c); }
        c.ids.push(it.b.osmId);
        for (const [x, z] of it.b.footprint) { c.min = [Math.min(c.min[0], x), Math.min(c.min[1], z)]; c.max = [Math.max(c.max[0], x), Math.max(c.max[1], z)]; }
      }
      const pos: number[] = [], col: number[] = [];
      for (const { b, m } of items) {
        const f = b.footprint;
        for (let k = 0; k < f.length; k++) {
          const [ax, az] = f[k], [bx, bz] = f[(k + 1) % f.length];
          pos.push(ax, groundY(ax, az) + 0.08, az, bx, groundY(bx, bz) + 0.08, bz);
          col.push(0.13, 0.62, 0.35, 0.13, 0.62, 0.35);
          if (!m.classification.heightPlaceholder) {
            pos.push(ax, m.floor0 + m.eave + 0.03, az, bx, m.floor0 + m.eave + 0.03, bz);
            col.push(0.79, 0.6, 0.18, 0.79, 0.6, 0.18);
          }
        }
      }
      const cPos: number[] = [], cCol: number[] = [], cIdx: number[] = [];
      for (const { b, isDetail, isGlb } of items) {
        if (!isDetail && !isGlb) continue;
        const f = orient(b.footprint), out = offsetRing(f, 1.4);
        for (let k = 0; k < f.length; k++) {
          const j = (k + 1) % f.length, base = cPos.length / 3;
          for (const [p, a] of [[f[k], 0.4], [f[j], 0.4], [out[j], 0], [out[k], 0]] as [XZ, number][]) {
            cPos.push(p[0], groundY(p[0], p[1]) + 0.18, p[1]);
            cCol.push(0.05, 0.04, 0.03, a);
          }
          cIdx.push(base, base + 2, base + 1, base, base + 3, base + 2);
        }
      }
      const contact = new THREE.BufferGeometry();
      contact.setAttribute('position', new THREE.Float32BufferAttribute(cPos, 3));
      contact.setAttribute('color', new THREE.Float32BufferAttribute(cCol, 4));
      contact.setIndex(cIdx);
      const lines = new THREE.BufferGeometry();
      lines.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      lines.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      const result: BaseBuiltCache = {
        shared: true,
        items, lines, contact, cells, loadMs,
        walls: toGeometry(walls), roofs: toGeometry(roofs),
        trimChunks: [...trimChunks.values()].flatMap((c) => [
          { min: c.min, max: c.max, geometry: toGeometry(c.arrays), near: true, on: TRIM_ON, off: TRIM_OFF, name: 'kit-trim' },
          ...(c.thin.index.length ? [{ min: c.min, max: c.max, geometry: toGeometry(c.thin), near: true, on: THIN_ON, off: THIN_OFF, name: 'kit-trim-thin' }] : []),
        ]),
        farChunks: [...farChunks.values()].map((c) => { const g = toGeometry(c.arrays); g.setAttribute('aCell', new THREE.Float32BufferAttribute(c.cells.map((k) => k + 1), 1)); return { min: c.min, max: c.max, geometry: g }; }),
        triangles: { walls: tri(walls), wallsFar: [...farChunks.values()].reduce((a, c) => a + tri(c.arrays), 0), trim: [...trimChunks.values()].reduce((a, c) => a + tri(c.arrays) + tri(c.thin), 0), roofs: tri(roofs) },
      };
      result.walls.userData.shared = true;
      result.roofs.userData.shared = true;
      result.contact.userData.shared = true;
      result.lines.userData.shared = true;
      for (const ch of result.trimChunks) ch.geometry.userData.shared = true;
      for (const ch of result.farChunks) ch.geometry.userData.shared = true;
      cachedBaseWuse2Built = result;
    }

    // 3. Pre-compile wall & roof shaders one-per-frame against a Wuse-II-matching warmScene
    const bundle = getBaseWuse2Shaders();
    const arrays = await texPromise;
    if (arrays && !bundle.texturesBound && opts.gl) {
      bundle.uniforms.uAlb.value = arrays.alb.tex;
      bundle.uniforms.uNor.value = arrays.nor.tex;
      bundle.uniforms.uRgh.value = arrays.rgh.tex;
      const info = bundle.uniforms.uLayerInfo.value.image.data as Float32Array;
      arrays.alb.means.forEach((mv, i) => { info[i * 4] = mv.x; info[i * 4 + 1] = mv.y; info[i * 4 + 2] = mv.z; });
      bundle.uniforms.uLayerInfo.value.needsUpdate = true;
      for (const t of [arrays.alb.tex, arrays.nor.tex, arrays.rgh.tex]) opts.gl.initTexture(t);
      bundle.uniforms.uTexReady.value = 1;
      bundle.texturesBound = true;
    }
    if (!bundle.compiled && opts.gl && opts.camera && opts.warmScene && cachedBaseWuse2Built) {
      const pairs: [THREE.BufferGeometry, THREE.Material][] = [
        [cachedBaseWuse2Built.walls, bundle.materials.wall],
        [cachedBaseWuse2Built.roofs, bundle.materials.roof],
      ];
      for (const [geo, mat] of pairs) {
        const sc = new THREE.Scene();
        const m = new THREE.Mesh(geo, mat);
        m.frustumCulled = false;
        sc.add(m);
        await opts.gl.compileAsync(sc, opts.camera, opts.warmScene).catch(() => undefined);
        await nextFrameYield();
      }
      bundle.compiled = true;
    }
  })();
  return prewarmBuildingsPromise;
}

export const StyledBuildings: React.FC<StyledBuildingsProps> = ({ buildings, ids, detailIds, groundY, roadDistance, onRoadSurface, roadLayers, obstacles, show, evidence, nearDetail, renderLabel, terrain, roads }) => {
  const isBaseWuse2 = terrain.origin[0] === -2040 && terrain.origin[1] === -1620;
  const built = useMemo(() => {
    if (isBaseWuse2 && cachedBaseWuse2Built && cachedBaseWuse2Built.items.length === ids.length) {
      return cachedBaseWuse2Built;
    }
    // walls: buildings without near detail (the UNKNOWN-height placeholders); wallsFar: the shader
    // facade of near-detail buildings (dithered out near the camera); trim: architectural masses
    // at every distance; roofs: all roofs incl. soffits and ridge caps. Near detail is built on
    // demand per cell, in a worker.
    const walls = emptyMesh(), roofs = emptyMesh();
    const trimChunks = new Map<string, { arrays: MeshArrays; thin: MeshArrays; min: XZ; max: XZ }>();
    const farChunks = new Map<string, { arrays: MeshArrays; cells: number[]; min: XZ; max: XZ }>();
    const cellIndex = new Map<string, number>();
    const opt = { groundY, roadDistance, onRoadSurface };
    const tri = (a: { index: number[] }) => a.index.length / 3;
    const t0 = performance.now();
    const items = ids.map((id) => buildings.find((b) => b.osmId === id)!).filter(Boolean).map((b) => {
      const isGlb = isGlbBuilding(b);
      const isDetail = detailIds.includes(b.osmId) && b.height != null && !isGlb;
      const f0 = b.footprint;
      const ccx = f0.reduce((s2, p) => s2 + p[0], 0) / f0.length, ccz = f0.reduce((s2, p) => s2 + p[1], 0) / f0.length;
      const ck = `${Math.floor(ccx / CHUNK)},${Math.floor(ccz / CHUNK)}`;
      let chunk = farChunks.get(ck);
      if (isDetail && !chunk) { chunk = { arrays: emptyMesh(), cells: [], min: [Infinity, Infinity], max: [-Infinity, -Infinity] }; farChunks.set(ck, chunk); }
      const cellKey = `${Math.floor(ccx / CELL)},${Math.floor(ccz / CELL)}`;
      if (isDetail && !cellIndex.has(cellKey)) cellIndex.set(cellKey, cellIndex.size);
      const v0 = isDetail ? chunk!.arrays.position.length / 3 : 0;
      if (isDetail && chunk) for (const [x, z] of f0) { chunk.min = [Math.min(chunk.min[0], x), Math.min(chunk.min[1], z)]; chunk.max = [Math.max(chunk.max[0], x), Math.max(chunk.max[1], z)]; }
      // GLB-assembled buildings keep their massing (storeys, eave, top) but not its walls and roof.
      const m = isGlb ? buildMassing(b, opt, emptyMesh(), emptyMesh()) : buildMassing(b, opt, isDetail ? chunk!.arrays : walls, roofs);
      if (isDetail) for (let k = v0; k < chunk!.arrays.position.length / 3; k++) chunk!.cells.push(cellIndex.get(cellKey)!);
      if (isDetail) {
        const d = emptyDetail();
        buildNearDetail(b, m, opt, d, { near: false, always: true });
        if (d.trim.index.length || d.trimThin.index.length) {
          const tk = `${Math.floor(ccx / TRIM_CHUNK)},${Math.floor(ccz / TRIM_CHUNK)}`;
          let tc = trimChunks.get(tk);
          if (!tc) { tc = { arrays: emptyMesh(), thin: emptyMesh(), min: [Infinity, Infinity], max: [-Infinity, -Infinity] }; trimChunks.set(tk, tc); }
          appendMesh(tc.arrays, d.trim);
          appendMesh(tc.thin, d.trimThin);
          for (const [x, z] of f0) { tc.min = [Math.min(tc.min[0], x), Math.min(tc.min[1], z)]; tc.max = [Math.max(tc.max[0], x), Math.max(tc.max[1], z)]; }
        }
        appendMesh(roofs, d.roofs);
      }
      const f = b.footprint;
      const cx = f.reduce((s, p) => s + p[0], 0) / f.length, cz = f.reduce((s, p) => s + p[1], 0) / f.length;
      return { b, m, isDetail, isGlb, cx, cz };
    });
    const loadMs = performance.now() - t0;
    performance.measure('geo:build', { start: t0, end: t0 + loadMs });
    // Cells of near-detail buildings.
    const cells = new Map<string, CellState>();
    for (const it of items) {
      if (!it.isDetail) continue;
      const key = `${Math.floor(it.cx / CELL)},${Math.floor(it.cz / CELL)}`;
      let c = cells.get(key);
      if (!c) { c = { key, index: cellIndex.get(key)!, near: false, ids: [], min: [Infinity, Infinity], max: [-Infinity, -Infinity], state: 'none', group: null, triangles: 0, lastNeeded: 0, buildMs: 0 }; cells.set(key, c); }
      c.ids.push(it.b.osmId);
      for (const [x, z] of it.b.footprint) { c.min = [Math.min(c.min[0], x), Math.min(c.min[1], z)]; c.max = [Math.max(c.max[0], x), Math.max(c.max[1], z)]; }
    }
    // Evidence outlines: footprint at the ground (VERIFIED, green) and the wall top (ESTIMATED, amber).
    const pos: number[] = [], col: number[] = [];
    for (const { b, m } of items) {
      const f = b.footprint;
      for (let k = 0; k < f.length; k++) {
        const [ax, az] = f[k], [bx, bz] = f[(k + 1) % f.length];
        pos.push(ax, groundY(ax, az) + 0.08, az, bx, groundY(bx, bz) + 0.08, bz);
        col.push(0.13, 0.62, 0.35, 0.13, 0.62, 0.35);
        if (!m.classification.heightPlaceholder) {
          pos.push(ax, m.floor0 + m.eave + 0.03, az, bx, m.floor0 + m.eave + 0.03, bz);
          col.push(0.79, 0.6, 0.18, 0.79, 0.6, 0.18);
        }
      }
    }
    // Soft contact shadow (ambient occlusion) on the ground: a 1.4 m strip around each detailed
    // footprint, fading from 40 % to 0, one transparent draw call.
    const cPos: number[] = [], cCol: number[] = [], cIdx: number[] = [];
    for (const { b, isDetail, isGlb } of items) {
      if (!isDetail && !isGlb) continue;
      const f = orient(b.footprint), out = offsetRing(f, 1.4);
      for (let k = 0; k < f.length; k++) {
        const j = (k + 1) % f.length, base = cPos.length / 3;
        for (const [p, a] of [[f[k], 0.4], [f[j], 0.4], [out[j], 0], [out[k], 0]] as [XZ, number][]) {
          cPos.push(p[0], groundY(p[0], p[1]) + 0.18, p[1]);
          cCol.push(0.05, 0.04, 0.03, a);
        }
        cIdx.push(base, base + 2, base + 1, base, base + 3, base + 2);
      }
    }
    const contact = new THREE.BufferGeometry();
    contact.setAttribute('position', new THREE.Float32BufferAttribute(cPos, 3));
    contact.setAttribute('color', new THREE.Float32BufferAttribute(cCol, 4));
    contact.setIndex(cIdx);
    const lines = new THREE.BufferGeometry();
    lines.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    lines.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    const result = {
      shared: isBaseWuse2,
      items, lines, contact, cells, loadMs,
      walls: toGeometry(walls), roofs: toGeometry(roofs),
      trimChunks: [...trimChunks.values()].flatMap((c) => [
        { min: c.min, max: c.max, geometry: toGeometry(c.arrays), near: true, on: TRIM_ON, off: TRIM_OFF, name: 'kit-trim' },
        ...(c.thin.index.length ? [{ min: c.min, max: c.max, geometry: toGeometry(c.thin), near: true, on: THIN_ON, off: THIN_OFF, name: 'kit-trim-thin' }] : []),
      ]),
      farChunks: [...farChunks.values()].map((c) => { const g = toGeometry(c.arrays); g.setAttribute('aCell', new THREE.Float32BufferAttribute(c.cells.map((k) => k + 1), 1)); return { min: c.min, max: c.max, geometry: g }; }),
      triangles: { walls: tri(walls), wallsFar: [...farChunks.values()].reduce((a, c) => a + tri(c.arrays), 0), trim: [...trimChunks.values()].reduce((a, c) => a + tri(c.arrays) + tri(c.thin), 0), roofs: tri(roofs) },
    };
    if (isBaseWuse2) {
      result.walls.userData.shared = true;
      result.roofs.userData.shared = true;
      result.contact.userData.shared = true;
      result.lines.userData.shared = true;
      for (const ch of result.trimChunks) ch.geometry.userData.shared = true;
      for (const ch of result.farChunks) ch.geometry.userData.shared = true;
      cachedBaseWuse2Built = result;
    }
    return result;
  }, [isBaseWuse2, buildings, ids, detailIds, groundY, roadDistance, onRoadSurface]);

  const shaderBundle = useMemo(() => {
    if (isBaseWuse2) return getBaseWuse2Shaders();
    const uniforms = createBuildingUniforms();
    const materials = createBuildingMaterials(uniforms);
    return { uniforms, materials, compiled: false, texturesBound: false };
  }, [isBaseWuse2]);
  const { uniforms, materials } = shaderBundle;
  const [ready, setReady] = useState(() => shaderBundle.texturesBound);
  const [shadersReady, setShadersReady] = useState(() => shaderBundle.compiled);
  const gl = useThree((st) => st.gl);
  const mainScene = useThree((st) => st.scene);
  const mainCamera = useThree((st) => st.camera);
  useEffect(() => {
    if (shaderBundle.compiled) { setShadersReady(true); return; }
    let live = true;
    const t0 = performance.now();
    // Compile only the materials actually used (wall + roof, plus nearDetail mats only when enabled),
    // staggered one material per frame so ANGLE/D3D11 never stalls a single frame on all shaders at once.
    const queue: [THREE.BufferGeometry, THREE.Material, boolean][] = [
      [built.walls, materials.wall, true],
      [built.roofs, materials.roof, true],
    ];
    let tiny: THREE.BufferGeometry | null = null;
    if (nearDetail || evidence) {
      tiny = new THREE.BufferGeometry();
      tiny.setAttribute('position', new THREE.Float32BufferAttribute([0, -1e4, 0, 1, -1e4, 0, 0, -1e4, 1], 3));
      tiny.setAttribute('normal', new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0], 3));
      tiny.setAttribute('color', new THREE.Float32BufferAttribute([1, 1, 1, 1, 1, 1, 1, 1, 1], 3));
      if (nearDetail) queue.push([tiny, materials.metal, true], [tiny, materials.glass, false], [tiny, materials.interior, false]);
      if (evidence) queue.push([tiny, materials.evidenceTypical, false], [tiny, materials.evidenceArtistic, false]);
    }
    (async () => {
      for (const [geo, mat, shadow] of queue) {
        if (!live) return;
        const warm = new THREE.Scene();
        const m = new THREE.Mesh(geo, mat);
        m.frustumCulled = false;
        m.castShadow = shadow;
        m.receiveShadow = shadow;
        warm.add(m);
        await gl.compileAsync(warm, mainCamera, mainScene).catch(() => undefined);
        await nextFrameYield();
      }
      if (!live) return;
      shaderBundle.compiled = true;
      rec.event('shaderWarmup', performance.now() - t0);
      performance.measure('geo:shaderWarmup', { start: t0, end: performance.now() });
      setShadersReady(true);
    })();
    return () => { live = false; tiny?.dispose(); };
  }, [gl, mainScene, mainCamera, materials, built, nearDetail, evidence, shaderBundle]);
  const mountedRef = useRef(false);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      setTimeout(() => {
        if (mountedRef.current) return;
        if (!isBaseWuse2) {
          uniforms.uLayerInfo.value.dispose();
          uniforms.uNearCells.value.dispose();
          for (const m of Object.values(materials)) m.dispose();
        }
        if (!built.shared) {
          built.walls.dispose();
          built.roofs.dispose();
          built.contact.dispose();
          built.lines.dispose();
          for (const ch of built.trimChunks) ch.geometry.dispose();
          for (const ch of built.farChunks) ch.geometry.dispose();
        }
      }, 0);
    };
  }, [isBaseWuse2, built, uniforms, materials]);
  useEffect(() => {
    let live = true;
    const tTex = performance.now();
    getFacadeArrays().then(({ alb: a, nor: n, rgh: r }) => {
      if (!live) return;
      uniforms.uAlb.value = a.tex; uniforms.uNor.value = n.tex; uniforms.uRgh.value = r.tex;
      // Mean colour of each layer (normalises textures to the kit colours); tile sizes kept.
      const info = uniforms.uLayerInfo.value.image.data as Float32Array;
      a.means.forEach((mv, i) => { info[i * 4] = mv.x; info[i * 4 + 1] = mv.y; info[i * 4 + 2] = mv.z; });
      uniforms.uLayerInfo.value.needsUpdate = true;
      performance.measure('geo:textures', { start: tTex, end: performance.now() });
      // Upload the texture arrays now (timed separately), not inside the first frame that uses them.
      const tUp = performance.now();
      for (const t of [a.tex, n.tex, r.tex]) gl.initTexture(t);
      performance.measure('geo:textureUpload', { start: tUp, end: performance.now() });
      uniforms.uTexReady.value = 1;
      setReady(true);
    });
    return () => { live = false; };
  }, [uniforms, gl]);
  useEffect(() => { uniforms.uEvidence.value = evidence ? 1 : 0; }, [evidence, uniforms]);

  // Buildings with the boutique family: the reference GLB is fetched and parsed once, its modules
  // are placed along each footprint (glbFacade.ts) and merged into five meshes for all of them,
  // in a full (near) and a light (far) version, switched by camera distance.
  type GlbSet = { walls: THREE.BufferGeometry; roofs: THREE.BufferGeometry; metal: THREE.BufferGeometry; glass: THREE.BufferGeometry; interior: THREE.BufferGeometry };
  type GlbBuilt = { near: GlbSet; far: GlbSet; reports: (GlbFacadeReport & { osmId: number })[]; farTriangles: number; ms: number; min: XZ; max: XZ; top: number; source: { nodes: number; meshes: number; materials: string[]; images: number; textures: number; generator: string; bytes: number } };
  const [glbBuilt, setGlbBuilt] = useState<GlbBuilt | null>(null);
  useEffect(() => {
    const targets = built.items.filter((i) => i.isGlb);
    if (!targets.length) { setGlbBuilt(null); return; }
    let live = true;
    let made: GlbBuilt | null = null;
    const t0 = performance.now();
    fetch(glbUrl).then((r) => r.arrayBuffer()).then((buf) => {
      if (!live) return;
      const glb = parseGlb(buf);
      const set = (lod: 'near' | 'far') => {
        const out = { walls: emptyMesh(), roofs: emptyMesh(), metal: emptySimple(), glass: emptySimple(), interior: emptySimple() };
        const reports = targets.map(({ b, m }) => ({ osmId: b.osmId, ...assembleGlbFacade(b, m, { groundY, roadDistance, onRoadSurface }, glb, out, lod) }));
        return { geo: { walls: toGeometry(out.walls), roofs: toGeometry(out.roofs), metal: simpleGeometry(out.metal), glass: simpleGeometry(out.glass), interior: simpleGeometry(out.interior) }, reports };
      };
      const near = set('near'), far = set('far');
      const pts = targets.flatMap((t) => t.b.footprint);
      made = {
        near: near.geo, far: far.geo, reports: near.reports, farTriangles: far.reports.reduce((a, r) => a + r.triangles, 0), ms: performance.now() - t0,
        min: [Math.min(...pts.map((q) => q[0])), Math.min(...pts.map((q) => q[1]))], max: [Math.max(...pts.map((q) => q[0])), Math.max(...pts.map((q) => q[1]))],
        top: Math.max(...targets.map((t) => t.m.floor0 + t.m.top)),
        source: { nodes: glb.nodes, meshes: glb.meshes, materials: glb.materials, images: glb.images, textures: glb.textures, generator: glb.generator, bytes: buf.byteLength },
      };
      performance.measure('geo:glbAssemble', { start: t0, end: performance.now() });
      setGlbBuilt(made);
      markShadowsDirty();
    });
    return () => {
      live = false;
      if (made) for (const set of [made.near, made.far]) for (const g of Object.values(set)) g.dispose();
    };
  }, [built, groundY, roadDistance, onRoadSurface]);
  // Trim chunks: hidden beyond TRIM_OFF, shown again within TRIM_ON (camera height included).
  const trimRefs = useRef<(THREE.Mesh | null)[]>([]);
  // Default: the approved facade shader. The lite trim shader is experimental (?trimShader=lite) until its benefit is measured.
  const [trimShader, setTrimShader] = useState<'lite' | 'full'>(() => (new URLSearchParams(window.location.search).get('trimShader') === 'lite' ? 'lite' : 'full'));
  useEffect(() => { ((import.meta.env?.DEV ? window : {}) as unknown as { __geoTrimShader: (m: 'lite' | 'full') => void }).__geoTrimShader = setTrimShader; }, []);
  useFrame(({ camera: cam }) => {
    const px = cam.position.x, pz = cam.position.z, py = cam.position.y;
    built.trimChunks.forEach((ch, i) => {
      const d = Math.hypot(Math.max(ch.min[0] - px, 0, px - ch.max[0]), Math.max(ch.min[1] - pz, 0, pz - ch.max[1]), Math.max(0, py - 40));
      const near = ch.near ? d < ch.off : d < ch.on;
      if (near !== ch.near) { ch.near = near; const m = trimRefs.current[i]; if (m) m.visible = near; markShadowsDirtySoon(); }
    });
  });
  // Near/far switch for the boutique (hysteresis), checked each frame without allocations.
  const glbNearRef = useRef<THREE.Group>(null), glbFarRef = useRef<THREE.Group>(null);
  const glbLod = useRef({ near: false, distance: 0 });
  useFrame(({ camera: cam }) => {
    if (!glbBuilt || !glbNearRef.current || !glbFarRef.current) return;
    const px = cam.position.x, pz = cam.position.z;
    // 3D distance (camera height included), so high overview cameras use the light version.
    const d = Math.hypot(Math.max(glbBuilt.min[0] - px, 0, px - glbBuilt.max[0]), Math.max(glbBuilt.min[1] - pz, 0, pz - glbBuilt.max[1]), Math.max(0, cam.position.y - glbBuilt.top));
    const L = glbLod.current;
    L.distance = d;
    const near = L.near ? d < GLB_FAR : d < GLB_NEAR;
    if (near !== L.near) { L.near = near; markShadowsDirtySoon(); }
    // Visibility is owned here (not a React prop), so re-renders never reset it.
    glbNearRef.current.visible = near; glbFarRef.current.visible = !near;
  });


  useEffect(() => { markShadowsDirty(); }, [show, nearDetail, built]);

  // ---- near-detail cells, built by a worker on demand
  const nearRoot = useMemo(() => new THREE.Group(), []);
  const workerRef = useRef<Worker | null>(null);
  const pendingRef = useRef(0);
  const evidenceRef = useRef(evidence);
  evidenceRef.current = evidence;
  const nearMats = (ev: boolean) => (ev ? [materials.wall, materials.evidenceTypical, materials.evidenceTypical, materials.evidenceTypical] : [materials.wall, materials.metal, materials.interior, materials.glass]);
  useEffect(() => {
    if (!nearDetail) return;
    const w = new Worker(new URL('./geo/nearDetail.worker.ts', import.meta.url), { type: 'module' });
    const detailBuildings = built.items.filter((i) => i.isDetail).map(({ b }) => ({ osmId: b.osmId, footprint: b.footprint, height: b.height, heightSource: b.heightSource, heightStatus: b.heightStatus, kind: b.kind, design: b.design, vary: b.vary, look: b.look }));
    w.postMessage({ type: 'init', buildings: detailBuildings, terrain, roads, roadLayers });
    w.onmessage = (e: MessageEvent) => {
      const t0 = performance.now();
      const msg = e.data;
      if (msg.type !== 'cell') return;
      pendingRef.current = Math.max(0, pendingRef.current - 1);
      const c = built.cells.get(msg.key);
      if (!c || c.state !== 'pending') return;
      const g = new THREE.Group();
      g.name = `near-${c.key}`;
      const geos = [fromPacked(msg.walls, true), fromPacked(msg.metal, false), fromPacked(msg.interior, false), fromPacked(msg.glass, false)];
      const mats = nearMats(evidenceRef.current);
      geos.forEach((geo, k) => {
        const mesh = new THREE.Mesh(geo, mats[k]);
        mesh.castShadow = k === 0; // walls with reveals cast shadows; small parts do not (cheaper)
        mesh.receiveShadow = k < 2;
        if (k === 3) mesh.renderOrder = 3;
        g.add(mesh);
      });
      c.triangles = geos.reduce((s, geo) => s + (geo.index ? geo.index.count / 3 : 0), 0);
      c.buildMs = msg.ms;
      c.group = g;
      c.state = 'ready';
      g.visible = false;
      nearRoot.add(g);
      rec.event('cell', performance.now() - t0, { key: c.key, tris: c.triangles, workerMs: msg.ms });
    };
    workerRef.current = w;
    return () => {
      w.terminate();
      workerRef.current = null;
      for (const c of built.cells.values()) {
        if (c.group) { nearRoot.remove(c.group); c.group.traverse((o) => (o as THREE.Mesh).geometry?.dispose()); }
        c.group = null; c.state = 'none';
      }
      pendingRef.current = 0;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [built, nearRoot, nearDetail]);
  // Evidence view: swap the near materials of built cells.
  useEffect(() => {
    const mats = nearMats(evidence);
    for (const c of built.cells.values()) c.group?.children.forEach((m, k) => { (m as THREE.Mesh).material = mats[k]; });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [evidence, built]);
  // Per frame: request cells the camera approaches (at most 2 in flight), show cells in range,
  // free the furthest unneeded cells beyond the memory cap.
  const lodInfo = useRef({ cellsReady: 0, cellsVisible: 0, buildingsVisible: 0, nearTriangles: 0, pending: 0, lastBuildMs: 0 });
  useFrame(({ camera }) => {
    const now = performance.now();
    const px = camera.position.x, pz = camera.position.z;
    let ready = 0, visible = 0, bVis = 0, tris = 0;
    for (const c of built.cells.values()) {
      // Distance from the camera to the cell's bounding box (no per-frame allocations here).
      const d = Math.hypot(Math.max(c.min[0] - px, 0, px - c.max[0]), Math.max(c.min[1] - pz, 0, pz - c.max[1]));
      // Hysteresis: switch to near detail within NEAR_ON, back to the far facade beyond NEAR_OFF.
      if (!c.near && d < NEAR_ON) c.near = true; else if (c.near && d > NEAR_OFF) c.near = false;
      const need = nearDetail && show && d < NEAR_OFF + 10;
      if (need) c.lastNeeded = now;
      if (need && c.state === 'none' && pendingRef.current < 2 && workerRef.current) {
        c.state = 'pending';
        pendingRef.current++;
        workerRef.current.postMessage({ type: 'cell', key: c.key, ids: c.ids });
      }
      if (c.state === 'ready' && c.group) {
        ready++;
        const vis = nearDetail && show && c.near;
        if (vis !== c.group.visible) markShadowsDirtySoon();
        c.group.visible = vis;
        if (c.group.visible) { visible++; bVis += c.ids.length; tris += c.triangles; }
        lodInfo.current.lastBuildMs = Math.max(lodInfo.current.lastBuildMs, c.buildMs);
      }
    }
    if (ready > MAX_CELLS) {
      const spare = [...built.cells.values()].filter((c) => c.state === 'ready' && c.group && !c.group.visible).sort((a, b) => a.lastNeeded - b.lastNeeded);
      for (const c of spare.slice(0, ready - MAX_CELLS)) {
        rec.event('evict', 0, { key: c.key });
        nearRoot.remove(c.group!);
        c.group!.traverse((o) => (o as THREE.Mesh).geometry?.dispose());
        c.group = null; c.state = 'none';
      }
      markShadowsDirtySoon();
    }
    // Far facade culled exactly where near geometry is shown.
    const flagTex = uniforms.uNearCells.value as THREE.DataTexture;
    const flags = flagTex.image.data as Uint8Array;
    let changed = false;
    for (const c of built.cells.values()) {
      const v = c.state === 'ready' && c.group?.visible ? 255 : 0;
      if (flags[(c.index + 1) * 4] !== v) { flags[(c.index + 1) * 4] = v; changed = true; }
    }
    if (changed) flagTex.needsUpdate = true;
    const li = lodInfo.current;
    li.cellsReady = ready; li.cellsVisible = visible; li.buildingsVisible = bVis; li.nearTriangles = tris; li.pending = pendingRef.current;
    ((import.meta.env?.DEV ? window : {}) as unknown as { __geoLod?: unknown }).__geoLod = lodInfo.current;
  });
  useEffect(() => {
    const w = (import.meta.env?.DEV ? window : {}) as unknown as { __geoBuildings: unknown };
    w.__geoBuildings = {
      texturesReady: ready && shadersReady,
      shadersReady,
      buildingCount: built.items.length,
      detailedCount: built.items.filter((i) => i.isDetail).length,
      placeholderCount: built.items.filter((i) => i.m.classification.heightPlaceholder).length,
      cells: built.cells.size,
      loadMs: Math.round(built.loadMs),
      triangles: built.triangles,
      lodBand: [NEAR_ON, NEAR_OFF],
      // Texture arrays (RGBA8 + mipmaps): colour 12 x 512², normal 12 x 512², roughness 12 x 256².
      textureMemoryMB: +((((12 * 512 * 512 * 4) * 2 + 12 * 256 * 256 * 4) * 1.333) / 1048576).toFixed(1),
      // Design families under review (ARTISTIC).
      families: built.items.filter((i) => i.b.design || i.m.style.family > 0).map(({ b, m, isGlb }) => ({ osmId: b.osmId, design: b.design, family: m.style.family, glb: isGlb, notes: m.notes })),
      glb: glbBuilt ? { reports: glbBuilt.reports, farTriangles: glbBuilt.farTriangles, ms: Math.round(glbBuilt.ms), source: glbBuilt.source, lod: glbLod.current } : null,
      glbReady: built.items.some((i) => i.isGlb) ? glbBuilt != null : true,
      buildings: built.items.map(({ m }) => ({ osmId: m.osmId, archetype: m.classification.archetype, storefront: m.classification.storefront, storeys: m.storeys, storeysBasis: m.storeysBasis, eave: +m.eave.toFixed(2), top: +m.top.toFixed(2), recordedHeight: m.recordedHeight, roofForm: m.style.roofForm, wall: m.style.wallName, roof: m.style.roofName, basis: m.classification.basis, notes: m.notes })),
    };
  }, [built, ready, shadersReady, glbBuilt]);
  const scene = useThree((st) => st.scene);
  useEffect(() => {
    // Debug hook for cost breakdowns: hide styled meshes by name (kit-walls, kit-walls-far, kit-trim, kit-roofs, kit-contact).
    ((import.meta.env?.DEV ? window : {}) as unknown as { __geoHide: unknown }).__geoHide = (names: string[]) => {
      scene.traverse((o) => { if (o.name.startsWith('kit-')) o.visible = !names.includes(o.name); });
    };
  }, [scene]);
  useLookHook(built.items, groundY, roadDistance, obstacles);
  // Debug hook for cost breakdown: hide near-detail parts or their shadows.
  useEffect(() => {
    ((import.meta.env?.DEV ? window : {}) as unknown as { __geoNearDebug: unknown }).__geoNearDebug = (o: { walls?: boolean; metal?: boolean; interior?: boolean; glass?: boolean; shadows?: boolean }) => {
      for (const c of built.cells.values()) {
        if (!c.group) continue;
        const [w, m, i, gl] = c.group.children as THREE.Mesh[];
        if (o.walls !== undefined) w.visible = o.walls;
        if (o.metal !== undefined) m.visible = o.metal;
        if (o.interior !== undefined) i.visible = o.interior;
        if (o.glass !== undefined) gl.visible = o.glass;
        if (o.shadows !== undefined) w.castShadow = o.shadows;
      }
    };
  }, [built]);
  // Evidence labels: the 12 nearest buildings within 200 m of the camera (refreshed each second).
  const { camera } = useThree();
  const [labelIds, setLabelIds] = useState<number[]>([]);
  useEffect(() => {
    if (!evidence) return;
    const update = () => {
      const near = built.items
        .map((i) => ({ id: i.b.osmId, d: Math.hypot(i.cx - camera.position.x, i.cz - camera.position.z) }))
        .filter((x) => x.d < 200).sort((a, b) => a.d - b.d).slice(0, 12).map((x) => x.id);
      setLabelIds((prev) => (prev.join() === near.join() ? prev : near));
    };
    update();
    const id = window.setInterval(update, 1000);
    return () => window.clearInterval(id);
  }, [evidence, built, camera]);
  if (!show) return null;
  // Building meshes are added once their shaders have compiled (in parallel, without blocking).
  if (!shadersReady) return <primitive object={nearRoot} />;
  return (
    <>
      <mesh name="kit-walls" geometry={built.walls} material={materials.wall} castShadow receiveShadow />
      {built.farChunks.map((ch, i) => <mesh key={i} name="kit-walls-far" geometry={ch.geometry} material={materials.wall} castShadow receiveShadow />)}
      {/* Drawn before the walls (renderOrder -1): the trim lies on wall faces, so the early depth test
          then skips the wall pixels it covers instead of shading them twice (measured: plaza view 52 → 59 fps class). */}
      {built.trimChunks.map((ch, i) => <mesh key={i} ref={(o) => { trimRefs.current[i] = o; }} name={ch.name} geometry={ch.geometry} material={trimShader === 'lite' ? materials.trimLite : materials.wall} castShadow receiveShadow renderOrder={-1} />)}
      <mesh name="kit-roofs" geometry={built.roofs} material={materials.roof} castShadow receiveShadow />
      <primitive object={nearRoot} />
      {glbBuilt && (['near', 'far'] as const).map((lod) => {
        const g = glbBuilt[lod];
        return (
          <group key={lod} ref={lod === 'near' ? glbNearRef : glbFarRef}>
            <mesh name={`kit-glb-walls-${lod}`} geometry={g.walls} material={materials.wall} castShadow receiveShadow renderOrder={-1} />
            <mesh name={`kit-glb-roofs-${lod}`} geometry={g.roofs} material={materials.roof} castShadow receiveShadow />
            <mesh name={`kit-glb-metal-${lod}`} geometry={g.metal} material={evidence ? materials.evidenceArtistic : materials.metal} castShadow={lod === 'near'} receiveShadow />
            {lod === 'near' && <mesh name="kit-glb-interior" geometry={g.interior} material={evidence ? materials.evidenceArtistic : materials.interior} />}
            {lod === 'near' && <mesh name="kit-glb-glass" geometry={g.glass} material={evidence ? materials.evidenceArtistic : materials.glass} renderOrder={3} />}
          </group>
        );
      })}
      {!evidence && <mesh name="kit-contact" geometry={built.contact} material={materials.contact} renderOrder={2} />}
      {evidence && (
        <>
          <lineSegments geometry={built.lines}>
            <lineBasicMaterial vertexColors />
          </lineSegments>
          {built.items.filter((i) => labelIds.includes(i.b.osmId)).map(({ b, m, cx, cz }) => {
            const c = m.classification;
            const text = `${c.archetype} · ${ARCHETYPE_NAMES[c.archetype]} (ESTIMATED) · ${c.heightPlaceholder ? 'height UNKNOWN' : `${m.storeys} storeys`} · ${c.storefront ? 'shops: OSM tag' : 'no shops'}`;
            return renderLabel(`kit-${b.osmId}`, text, [cx, m.floor0 + m.top + 4, cz]);
          })}
        </>
      )}
    </>
  );
};
