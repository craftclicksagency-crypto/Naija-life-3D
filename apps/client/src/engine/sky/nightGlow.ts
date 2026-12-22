import * as THREE from 'three';
import { lowEnd } from '../deviceProfile';

/**
 * Night lighting without lights: a soft pool painted over the ground under each street lamp and in front of each moving
 * car, and a glow at the lamp itself. Two draw calls at night, none by day, at any number of lamps. (Real lights would
 * cost every lit pixel in the game, and switching them on would rebuild every shader.)
 */
export interface Pool { x: number; y: number; z: number; /** Half sizes across and along, and heading. */ w: number; l: number; yaw: number; /** Ground slope along x and z. */ sx: number; sz: number; r: number; g: number; b: number }
export interface Glow { x: number; y: number; z: number; size: number; r: number; g: number; b: number }
export const MAX_POOLS = lowEnd ? 22 : 64, MAX_GLOWS = lowEnd ? 40 : 110;

function layer(max: number, size: number, vertexShader: string, fragmentShader: string) {
  const geo = new THREE.InstancedBufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, -1, 1, 0, -1, -1, 0, 1, 1, 0, 1], 3));
  geo.setIndex([0, 2, 1, 1, 2, 3]);
  const at = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4), shape = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4), colour = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3);
  for (const a of [at, shape, colour]) a.setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('iAt', at); geo.setAttribute('iShape', shape); geo.setAttribute('iColour', colour);
  geo.instanceCount = 0;
  const uniforms = { uPower: { value: 0 }, uHaze: { value: 0 } };
  const mat = new THREE.ShaderMaterial({ uniforms, vertexShader, fragmentShader, transparent: true, depthWrite: false, toneMapped: false, fog: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false; mesh.raycast = () => undefined; mesh.renderOrder = size;
  return { mesh, geo, mat, uniforms, at, shape, colour };
}
const POOL_VERTEX = /* glsl */ `
attribute vec4 iAt, iShape; attribute vec3 iColour; uniform float uHaze; varying vec2 vP; varying vec3 vC;
void main() {
  vec2 q = position.xz * iShape.xy; float c = cos(iAt.w), s = sin(iAt.w);
  vec2 w = vec2(q.x * c + q.y * s, -q.x * s + q.y * c);
  vec4 p = viewMatrix * vec4(iAt.x + w.x, iAt.y + dot(w, iShape.zw), iAt.z + w.y, 1.0);
  vP = position.xz; vC = iColour * exp(-uHaze * length(p.xyz)); gl_Position = projectionMatrix * p;
}`;
const POOL_FRAGMENT = 'uniform float uPower; varying vec2 vP; varying vec3 vC; void main(){ float f = max(0.0, 1.0 - dot(vP, vP)); gl_FragColor = vec4(vC * f * f * uPower, 1.0); }';
const GLOW_VERTEX = /* glsl */ `
attribute vec4 iAt; attribute vec3 iColour; uniform float uHaze; varying vec2 vP; varying vec3 vC;
void main() {
  vec4 p = viewMatrix * vec4(iAt.xyz, 1.0); float d = length(p.xyz);
  p.xy += position.xz * iAt.w * (1.0 + d * 0.012); p.z += 0.25;
  vP = position.xz; vC = iColour * exp(-uHaze * d); gl_Position = projectionMatrix * p;
}`;
const GLOW_FRAGMENT = 'uniform float uPower; varying vec2 vP; varying vec3 vC; void main(){ float r = length(vP), f = max(0.0, 1.0 - r); gl_FragColor = vec4((vC * f * f * 0.75 + 1.0 - smoothstep(0.1, 0.24, r)) * uPower * smoothstep(0.0, 0.2, f), 1.0); }';

export function createNightGlow() {
  const pools = layer(MAX_POOLS, 10, POOL_VERTEX, POOL_FRAGMENT), glows = layer(MAX_GLOWS, 11, GLOW_VERTEX, GLOW_FRAGMENT);
  pools.mesh.name = 'night-pools'; glows.mesh.name = 'night-glows';
  return {
    meshes: [pools.mesh, glows.mesh],
    fill(p: Pool[], g: Glow[]) {
      const np = Math.min(MAX_POOLS, p.length), ng = Math.min(MAX_GLOWS, g.length);
      for (let i = 0; i < np; i++) { const q = p[i]; pools.at.setXYZW(i, q.x, q.y, q.z, q.yaw); pools.shape.setXYZW(i, q.w, q.l, q.sx, q.sz); pools.colour.setXYZ(i, q.r, q.g, q.b); }
      for (let i = 0; i < ng; i++) { const q = g[i]; glows.at.setXYZW(i, q.x, q.y, q.z, q.size); glows.colour.setXYZ(i, q.r, q.g, q.b); }
      pools.geo.instanceCount = np; glows.geo.instanceCount = ng;
      for (const a of [pools.at, pools.shape, pools.colour, glows.at, glows.colour]) a.needsUpdate = true;
    },
    set(power: number, haze: number) {
      for (const l of [pools, glows]) { l.mesh.visible = power > 0.02; l.uniforms.uPower.value = power; l.uniforms.uHaze.value = haze; }
    },
  };
}
