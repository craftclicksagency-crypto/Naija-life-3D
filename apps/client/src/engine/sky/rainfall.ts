import * as THREE from 'three';
import { lowEnd } from '../deviceProfile';

/** Falling rain: thin streaks in a box that moves with the camera, all worked out on the GPU. One draw call, none when dry. */
const BOX = new THREE.Vector3(22, 13, 22);
const COUNT = lowEnd ? 900 : 2400;
export function createRain() {
  const pos = new Float32Array(COUNT * 12), corner = new Float32Array(COUNT * 8), index = new Uint16Array(COUNT * 6);
  const rnd = (i: number, s: number) => { const v = Math.sin(i * 12.9898 + s * 78.233) * 43758.5453; return v - Math.floor(v); };
  for (let i = 0; i < COUNT; i++) {
    const p = [rnd(i, 1), rnd(i, 2), rnd(i, 3)];
    for (let k = 0; k < 4; k++) { pos.set(p, (i * 4 + k) * 3); corner.set([k % 2 ? 1 : -1, k < 2 ? 0 : 1], (i * 4 + k) * 2); }
    index.set([0, 1, 2, 2, 1, 3].map((v) => v + i * 4), i * 6);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aCorner', new THREE.BufferAttribute(corner, 2));
  geo.setIndex(new THREE.BufferAttribute(index, 1));
  const u = { uTime: { value: 0 }, uColour: { value: new THREE.Vector3() }, uAlpha: { value: 0 }, uBox: { value: BOX } };
  const mat = new THREE.ShaderMaterial({
    uniforms: u, transparent: true, depthWrite: false, toneMapped: false, fog: false, side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
attribute vec2 aCorner; uniform float uTime; uniform vec3 uBox; varying float vA;
void main() {
  const vec3 fall = vec3(1.4, -11.0, 0.6); // a little wind
  vec3 speed = fall * (0.85 + 0.3 * fract(position.x * 17.0));
  // a drop keeps its place in the world while the camera moves; leaving the box, it comes back on the other side
  vec3 p = cameraPosition + (fract((position * uBox + speed * uTime - cameraPosition) / uBox) - 0.5) * uBox;
  vec3 along = normalize(speed), side = normalize(cross(along, cameraPosition - p));
  float d = distance(p, cameraPosition);
  // never thinner than about a pixel far away
  p += along * aCorner.y * 0.55 + side * aCorner.x * (0.004 + d * 0.0011);
  vA = smoothstep(0.6, 2.0, d) * (1.0 - smoothstep(7.0, 11.0, d)) * (0.35 + 0.65 * aCorner.y);
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}`,
    fragmentShader: 'uniform vec3 uColour; uniform float uAlpha; varying float vA; void main(){ gl_FragColor = vec4(uColour, uAlpha * vA); }',
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'rain'; mesh.frustumCulled = false; mesh.raycast = () => undefined; mesh.renderOrder = 20;
  geo.setDrawRange(0, 0);
  return {
    mesh,
    set(amount: number, time: number, colour: [number, number, number]) {
      // invisible, it costs nothing; the streaks grow in number with the rain
      mesh.visible = amount > 0.02;
      geo.setDrawRange(0, Math.round(COUNT * Math.min(1, 0.25 + amount * 0.75)) * 6);
      u.uTime.value = time % 1100; u.uAlpha.value = 0.34 + 0.3 * amount; u.uColour.value.fromArray(colour);
    },
  };
}
