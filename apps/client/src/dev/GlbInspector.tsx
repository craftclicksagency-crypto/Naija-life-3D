import React, { useEffect, useMemo, useState } from 'react';
import * as THREE from 'three';
import { Canvas, useThree } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import glbUrl from '../world/wuse2/geo/models/niger-life-building-001.glb?url';

/**
 * Dev tool (?geoGreybox&glbInspect): inspection of the user-supplied "Niger Life building 001.glb"
 * (a copy; the original file is never modified). Shows the file exactly as authored ("layout"),
 * or every node on a labelled grid ("parts"), with per-node statistics.
 * Test hooks: window.__glbInfo, window.__glbView(name), window.__glbMode('layout' | 'parts').
 */
interface NodeInfo { name: string; mesh: string; verts: number; tris: number; materials: string[]; size: [number, number, number] }

const Label: React.FC<{ text: string; position: [number, number, number] }> = ({ text, position }) => {
  const sprite = useMemo(() => {
    const c = document.createElement('canvas');
    const ctx = c.getContext('2d')!;
    ctx.font = '600 40px system-ui, sans-serif';
    const w = Math.ceil(ctx.measureText(text).width) + 24;
    c.width = w; c.height = 56;
    ctx.font = '600 40px system-ui, sans-serif';
    ctx.fillStyle = 'rgba(255,255,255,0.9)'; ctx.fillRect(0, 0, w, 56);
    ctx.fillStyle = '#111827'; ctx.textBaseline = 'middle'; ctx.fillText(text, 12, 30);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthTest: false, sizeAttenuation: false }));
    s.scale.set((0.022 * w) / 56, 0.022, 1);
    s.renderOrder = 10;
    return s;
  }, [text]);
  return <primitive object={sprite} position={position} />;
};

const Env: React.FC = () => {
  const { gl, scene } = useThree();
  useEffect(() => {
    const sky = new THREE.Scene();
    const mat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      vertexShader: 'varying vec3 vD; void main(){ vD = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'varying vec3 vD; void main(){ float y = vD.y; vec3 c = y > 0.0 ? mix(vec3(0.86), vec3(0.32,0.5,0.8), pow(y,0.6)) : mix(vec3(0.7), vec3(0.42,0.33,0.22), pow(-y,0.4)); gl_FragColor = vec4(c,1.0); }',
    });
    sky.add(new THREE.Mesh(new THREE.SphereGeometry(100, 32, 16), mat));
    const pm = new THREE.PMREMGenerator(gl);
    const rt = pm.fromScene(sky, 0.02);
    scene.environment = rt.texture;
    return () => { scene.environment = null; rt.dispose(); pm.dispose(); };
  }, [gl, scene]);
  return null;
};

const Model: React.FC<{ mode: 'layout' | 'parts'; onInfo: (i: { nodes: NodeInfo[]; size: number[]; tris: number }) => void }> = ({ mode, onInfo }) => {
  const [gltf, setGltf] = useState<THREE.Group | null>(null);
  const { camera } = useThree();
  const controls = useThree((s) => s.controls) as unknown as { target: THREE.Vector3; update: () => void } | null;
  useEffect(() => { new GLTFLoader().load(glbUrl, (g) => setGltf(g.scene)); }, []);
  const layout = useMemo(() => {
    if (!gltf) return null;
    gltf.updateMatrixWorld(true);
    const nodes: NodeInfo[] = [];
    const parts: { obj: THREE.Object3D; info: NodeInfo; box: THREE.Box3 }[] = [];
    let tris = 0;
    gltf.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      const g = m.geometry as THREE.BufferGeometry;
      const t = (g.index ? g.index.count : g.attributes.position.count) / 3;
      tris += t;
      const box = new THREE.Box3().setFromObject(m);
      const sz = box.getSize(new THREE.Vector3());
      const mats = (Array.isArray(m.material) ? m.material : [m.material]).map((x) => x.name);
      // Group primitives of one node (GLTFLoader splits multi-material meshes into a Group).
      const owner = m.parent && m.parent.type === 'Group' && m.parent !== gltf ? m.parent : m;
      const existing = parts.find((p) => p.obj === owner);
      if (existing) {
        existing.info.verts += g.attributes.position.count; existing.info.tris += t; existing.info.materials.push(...mats);
        existing.box.union(box);
        return;
      }
      const info: NodeInfo = { name: owner.name, mesh: g.name, verts: g.attributes.position.count, tris: t, materials: mats, size: [sz.x, sz.y, sz.z] };
      nodes.push(info);
      parts.push({ obj: owner, info, box });
    });
    for (const p of parts) { const s = p.box.getSize(new THREE.Vector3()); p.info.size = [s.x, s.y, s.z]; p.info.materials = [...new Set(p.info.materials)]; }
    const total = new THREE.Box3().setFromObject(gltf).getSize(new THREE.Vector3());
    return { nodes, parts, tris, size: [total.x, total.y, total.z] };
  }, [gltf]);
  useEffect(() => { if (layout) onInfo({ nodes: layout.nodes, size: layout.size, tris: layout.tris }); }, [layout, onInfo]);
  // "parts": every node on a grid, sorted by kind, each standing on its own ground cell.
  const grid = useMemo(() => {
    if (!layout) return [];
    const order = [...layout.parts].sort((a, b) => a.info.name.localeCompare(b.info.name)).filter((p) => p.info.name !== 'building_base');
    const cols = 6, cell = 7;
    return order.map((p, i) => {
      const clone = p.obj.clone(true);
      const box = new THREE.Box3().setFromObject(p.obj);
      const c = box.getCenter(new THREE.Vector3());
      const x = (i % cols) * cell, z = Math.floor(i / cols) * cell;
      const wrap = new THREE.Group();
      // Keep the authored orientation and scale; move it so it stands centred on its cell.
      clone.position.set(clone.position.x - c.x + x, clone.position.y - box.min.y, clone.position.z - c.z + z);
      wrap.add(clone);
      return { wrap, label: `${p.info.name} · ${p.info.size.map((v) => v.toFixed(2)).join('×')} m`, at: [x, Math.min(box.max.y - box.min.y, 6) + 0.6, z] as [number, number, number] };
    });
  }, [layout]);
  useEffect(() => {
    const view = (name: string) => {
      const set = (p: [number, number, number], t: [number, number, number]) => { camera.position.set(...p); camera.lookAt(...t); if (controls) { controls.target.set(...t); controls.update(); } };
      if (mode === 'layout') {
        if (name === 'front') set([0, 6, 40], [0, 3, 5]);
        else if (name === 'back') set([0, 8, -30], [0, 3, 5]);
        else if (name === 'side') set([45, 8, 10], [0, 3, 10]);
        else if (name === 'top') set([-2, 70, 14.2], [-2, 0, 14.2]);
        else if (name === 'walls') set([8, 4, 9], [8, 1.5, 0]);
        else set([-35, 25, 45], [-2, 2, 10]);
      } else {
        if (name === 'walls') set([8, 7, 16], [8, 1.5, 0]);
        else if (name === 'props') set([14, 10, 30], [14, 1, 18]);
        else set([17.5, 30, 40], [17.5, 0, 14]);
      }
    };
    (window as unknown as { __glbView: unknown }).__glbView = view;
    // Free camera and single-part display for close inspection of one module.
    (window as unknown as { __glbCam: unknown }).__glbCam = (p: [number, number, number], t: [number, number, number]) => { camera.position.set(...p); camera.lookAt(...t); if (controls) { controls.target.set(...t); controls.update(); } };
    (window as unknown as { __glbSolo: unknown }).__glbSolo = (names: string[] | null) => { gltf?.traverse((o) => { if (o.parent === gltf) o.visible = !names || names.includes(o.name); }); };
    view('oblique');
  }, [camera, controls, mode, gltf]);
  if (!gltf) return null;
  return mode === 'layout' ? <primitive object={gltf} /> : (
    <>
      {grid.map((g, i) => (
        <group key={i}>
          <primitive object={g.wrap} />
          <Label text={g.label} position={g.at} />
          <mesh position={[g.at[0], -0.01, g.at[2]]} rotation={[-Math.PI / 2, 0, 0]}>
            <planeGeometry args={[6.5, 6.5]} />
            <meshStandardMaterial color="#d6d3cc" />
          </mesh>
        </group>
      ))}
    </>
  );
};

export const GlbInspector: React.FC = () => {
  const [mode, setMode] = useState<'layout' | 'parts'>('layout');
  const [info, setInfo] = useState<{ nodes: NodeInfo[]; size: number[]; tris: number } | null>(null);
  useEffect(() => {
    const w = window as unknown as { __glbMode: unknown; __glbInfo: unknown };
    w.__glbMode = setMode;
    w.__glbInfo = info;
  }, [info]);
  return (
    <div style={{ position: 'fixed', inset: 0, background: '#cfd8e3' }}>
      <div style={{ position: 'absolute', zIndex: 2, top: 12, left: 12, background: 'rgba(255,255,255,0.93)', font: '12px/1.45 system-ui, sans-serif', padding: '8px 10px', borderRadius: 8, maxWidth: 360 }} data-testid="glb-panel">
        <div style={{ fontWeight: 700 }}>Niger Life building 001.glb (copy, read-only source)</div>
        {info && <div>{info.nodes.length} mesh nodes · {info.tris.toLocaleString()} triangles · extent {info.size.map((v) => v.toFixed(1)).join(' × ')} m (x × y × z)</div>}
        <div style={{ display: 'flex', gap: 4, marginTop: 6, flexWrap: 'wrap' }}>
          <button type="button" onClick={() => setMode('layout')} aria-pressed={mode === 'layout'}>As authored</button>
          <button type="button" onClick={() => setMode('parts')} aria-pressed={mode === 'parts'}>Parts grid</button>
          {(mode === 'layout' ? ['oblique', 'front', 'back', 'side', 'top', 'walls'] : ['overview', 'walls', 'props']).map((v) => (
            <button key={v} type="button" onClick={() => (window as unknown as { __glbView: (x: string) => void }).__glbView(v)}>{v}</button>
          ))}
        </div>
      </div>
      <Canvas shadows camera={{ fov: 45, near: 0.05, far: 2000 }}>
        <color attach="background" args={['#cfd8e3']} />
        <Env />
        <hemisphereLight args={['#dfe9f5', '#a08a66', 0.35]} />
        <directionalLight position={[30, 50, 25]} intensity={2.8} castShadow />
        <Model mode={mode} onInfo={setInfo} />
        <gridHelper args={[120, 120, '#9aa3ad', '#b8c0c8']} position={[0, -0.005, 0]} />
        <OrbitControls makeDefault />
      </Canvas>
    </div>
  );
};
