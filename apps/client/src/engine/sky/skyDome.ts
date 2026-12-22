import * as THREE from 'three';
import { lowEnd } from '../deviceProfile';
import type { SkyLook } from './skyCore';

/**
 * The sky: colours by height, sun, moon, stars and moving clouds. One triangle over the whole screen at the far end of
 * the view, drawn after everything solid, so only the pixels where sky shows are worked out. Colours are the ones shown
 * on screen (as the sky pictures it replaces, it is not tone mapped), and the fog uses the same horizon colour.
 */
function* noise(size: number) {
  // two cloud patterns that repeat without a seam (R, G) and scattered stars (B)
  const data = new Uint8Array(size * size * 4);
  const hash = (x: number, y: number, s: number) => { const v = Math.sin(x * 127.1 + y * 311.7 + s * 74.7) * 43758.5453; return v - Math.floor(v); };
  for (const [channel, cells] of [[0, 4], [1, 7]]) {
    const sum = new Float32Array(size * size);
    for (let octave = 0, n = cells, amp = 1; octave < 4; octave++, n *= 2, amp *= 0.52) {
      const grid = Float32Array.from({ length: n * n }, (_, i) => hash(i % n, Math.floor(i / n), channel * 9 + octave));
      for (let y = 0; y < size; y++) {
        const fy = (y / size) * n, y0 = Math.floor(fy), ty = fy - y0, sy = ty * ty * (3 - 2 * ty);
        for (let x = 0; x < size; x++) {
          const fx = (x / size) * n, x0 = Math.floor(fx), tx = fx - x0, sx = tx * tx * (3 - 2 * tx), x1 = (x0 + 1) % n, y1 = (y0 + 1) % n;
          const a = grid[y0 * n + x0], b = grid[y0 * n + x1], c = grid[y1 * n + x0], d = grid[y1 * n + x1];
          sum[y * size + x] += amp * (a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy);
        }
      }
      yield;
    }
    // even out: a value is the share of the sky below it, so a cover of 0.3 clouds about 0.3 of the sky
    const order = Float32Array.from(sum).sort();
    for (let i = 0; i < sum.length; i++) {
      let lo = 0, hi = order.length - 1;
      while (lo < hi) { const m = (lo + hi) >> 1; if (order[m] < sum[i]) lo = m + 1; else hi = m; }
      data[i * 4 + channel] = (lo / (order.length - 1)) * 255;
    }
    yield;
  }
  for (let i = 0; i < size * size; i++) { data[i * 4 + 2] = hash(i % size, Math.floor(i / size), 5) > 0.9975 ? 90 + 165 * hash(i, 1, 6) : 0; data[i * 4 + 3] = 255; }
  const t = new THREE.DataTexture(data, size, size);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true;
  t.userData.shared = true;
  return t;
}
let picture: THREE.DataTexture | null = null;
/** Made once (about the cost of one small model), in steps when the caller has time for that. */
export function* prepareSky() { picture ??= yield* noise(lowEnd ? 128 : 256); return picture; }

const VERTEX = /* glsl */ `
varying vec3 vRay;
void main() {
  vec4 p = inverse(projectionMatrix) * vec4(position.xy, 1.0, 1.0);
  vRay = transpose(mat3(viewMatrix)) * (p.xyz / p.w);
  gl_Position = vec4(position.xy, 1.0, 1.0);
}`;
const FRAGMENT = /* glsl */ `
varying vec3 vRay;
uniform vec3 uZenith, uMid, uHorizon, uGround, uGlow, uCloudLit, uCloudDark, uSun, uMoon;
uniform float uCloud, uStars, uFlash, uSunShows;
uniform vec4 uDrift;
uniform sampler2D uNoise;
void main() {
  vec3 d = normalize(vRay);
  float up = max(d.y, 0.0);
  vec3 c = mix(uHorizon, uMid, smoothstep(0.0, 0.36, up));
  c = mix(c, uZenith, smoothstep(0.22, 0.95, up));
  float s = max(dot(d, uSun), 0.0), m = max(dot(d, uMoon), 0.0);
  c += uGlow * (pow(s, 5.0) * 0.45 + pow(s, 48.0) * 0.6);
  vec2 p = d.xz / (d.y + 0.14);
  if (uStars > 0.01 && d.y > 0.0) {
    // spread evenly from overhead to the horizon, where the clouds' flat projection would stretch them
    c += texture2D(uNoise, d.xz / (1.0 + d.y) * 2.6).b * uStars * smoothstep(0.02, 0.3, d.y) * vec3(0.85, 0.9, 1.0);
    c += uStars * (vec3(0.9, 0.92, 0.86) * smoothstep(0.99975, 0.99985, m) * (0.8 + 0.2 * texture2D(uNoise, d.xy * 9.0).r) + vec3(0.1, 0.13, 0.2) * pow(m, 220.0));
  }
  c += uSunShows * vec3(1.0, 0.93, 0.78) * (smoothstep(0.9997, 0.99985, s) + 0.35 * pow(s, 900.0));
  if (d.y > 0.0) {
    float big = texture2D(uNoise, p * 0.085 + uDrift.xy).r;
    float n = big * 0.68 + texture2D(uNoise, p * 0.24 + uDrift.zw).g * 0.32;
    // the mix of two even patterns bunches in the middle: stretch it back so the cover is the share of cloudy sky
    n = clamp((n - 0.5) * 1.35 + 0.5, 0.0, 1.0);
    float edge = 1.0 - uCloud * 1.12;
    float a = smoothstep(edge, edge + 0.22, n) * smoothstep(0.0, 0.16, d.y);
    // thick parts are darker underneath, edges and the side towards the sun are bright
    float thick = smoothstep(edge + 0.1, edge + 0.75, n);
    float side = big - texture2D(uNoise, (p + uSun.xz * 0.5) * 0.085 + uDrift.xy).r;
    vec3 cloud = mix(uCloudLit, uCloudDark, clamp(thick * 0.85 - side * 1.1, 0.0, 1.0)) + uGlow * pow(s, 12.0) * (1.0 - thick) * 0.7;
    c = mix(c, cloud + uFlash * vec3(0.5, 0.54, 0.65) * (0.35 + 0.65 * big), a * 0.94);
  }
  c = mix(uGround, c, smoothstep(-0.03, 0.0, d.y));
  // a grain too fine to see, so the slow colour steps of a night sky do not show as bands
  c += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 160.0;
  gl_FragColor = vec4(c, 1.0);
}`;

export function createSkyDome() {
  const v3 = () => ({ value: new THREE.Vector3() });
  const u = {
    uZenith: v3(), uMid: v3(), uHorizon: v3(), uGround: v3(), uGlow: v3(), uCloudLit: v3(), uCloudDark: v3(), uSun: v3(), uMoon: v3(),
    uCloud: { value: 0 }, uStars: { value: 0 }, uFlash: { value: 0 }, uSunShows: { value: 1 }, uDrift: { value: new THREE.Vector4() }, uNoise: { value: picture as THREE.Texture | null },
  };
  const mat = new THREE.ShaderMaterial({ vertexShader: VERTEX, fragmentShader: FRAGMENT, uniforms: u, depthWrite: false, toneMapped: false, fog: false });
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'sky-dome'; mesh.frustumCulled = false; mesh.renderOrder = 1000; mesh.raycast = () => undefined;
  return {
    mesh,
    set(l: SkyLook, sun: THREE.Vector3, moon: THREE.Vector3, drift: number, flash: number, sunShows: number) {
      for (const [k, v] of [['uZenith', l.zenith], ['uMid', l.mid], ['uHorizon', l.horizon], ['uGround', l.ground], ['uGlow', l.glow], ['uCloudLit', l.cloudLit], ['uCloudDark', l.cloudDark]] as const) u[k].value.fromArray(v);
      u.uSun.value.copy(sun); u.uMoon.value.copy(moon); u.uCloud.value = l.cloud; u.uStars.value = l.stars; u.uFlash.value = flash; u.uSunShows.value = sunShows;
      u.uDrift.value.set((drift * 0.0011) % 1, (drift * 0.0005) % 1, (drift * 0.0021) % 1, (drift * -0.0004) % 1);
      u.uNoise.value = picture;
    },
  };
}

/**
 * Light and reflections from a clear daytime sky, made once and kept for both worlds. The hour and the weather change its
 * strength (scene.environmentIntensity), not the picture: filtering a new one freezes a phone.
 */
let environment: THREE.Texture | null = null;
export function skyEnvironment(gl: THREE.WebGLRenderer): THREE.Texture {
  if (!environment) {
    const scene = new THREE.Scene();
    const mat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      vertexShader: 'varying vec3 vD; void main(){ vD = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'varying vec3 vD; void main(){ float y = vD.y; vec3 zenith = vec3(0.32, 0.50, 0.80), horizon = vec3(0.86, 0.86, 0.84), ground = vec3(0.42, 0.33, 0.22); vec3 c = y > 0.0 ? mix(horizon, zenith, pow(y, 0.6)) : mix(horizon * 0.8, ground, pow(-y, 0.4)); gl_FragColor = vec4(c, 1.0); }',
    });
    const sphere = new THREE.SphereGeometry(100, 24, 12);
    scene.add(new THREE.Mesh(sphere, mat));
    const pm = new THREE.PMREMGenerator(gl);
    environment = pm.fromScene(scene, 0.02).texture;
    environment.userData.shared = true;
    pm.dispose(); mat.dispose(); sphere.dispose();
  }
  return environment;
}
