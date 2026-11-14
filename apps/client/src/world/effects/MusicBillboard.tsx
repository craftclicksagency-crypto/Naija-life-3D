import React, { useEffect } from 'react';
import * as THREE from 'three';
import { GENRE_META, naijaBeats, useNaijaBeats, type MusicTrack } from '../../gameplay/naijaBeats';

interface SharedBillboardAssets {
  poleGeo: THREE.CylinderGeometry;
  frameGeo: THREE.BoxGeometry;
  screenGeo: THREE.PlaneGeometry;
  poleMat: THREE.MeshStandardMaterial;
  frameMat: THREE.MeshStandardMaterial;
  screenMat: THREE.MeshStandardMaterial;
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D | null;
  tex: THREE.CanvasTexture;
  lastSignature: string;
}

let shared: SharedBillboardAssets | null = null;

function getSharedBillboardAssets(): SharedBillboardAssets {
  if (shared) return shared;
  const canvas = document.createElement('canvas');
  canvas.width = 768;
  canvas.height = 384;
  const ctx = canvas.getContext('2d');
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.userData.shared = true;

  const poleGeo = new THREE.CylinderGeometry(0.18, 0.22, 6.2, 10);
  const frameGeo = new THREE.BoxGeometry(6.6, 3.4, 0.28);
  const screenGeo = new THREE.PlaneGeometry(6.2, 3.0);
  const poleMat = new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.45, metalness: 0.7 });
  const frameMat = new THREE.MeshStandardMaterial({ color: '#090d12', roughness: 0.5, metalness: 0.4 });
  const screenMat = new THREE.MeshStandardMaterial({
    map: tex,
    emissive: '#ffffff',
    emissiveMap: tex,
    emissiveIntensity: 0.55,
    roughness: 0.35,
  });

  [poleGeo, frameGeo, screenGeo].forEach((g) => {
    g.userData.shared = true;
  });
  [poleMat, frameMat, screenMat].forEach((m) => {
    m.userData.shared = true;
  });

  shared = {
    poleGeo,
    frameGeo,
    screenGeo,
    poleMat,
    frameMat,
    screenMat,
    canvas,
    ctx,
    tex,
    lastSignature: '',
  };
  return shared;
}

function paintBillboard(assets: SharedBillboardAssets, top: MusicTrack) {
  const sig = `${top.id}|${top.title}|${top.artist}|${top.streams}|${top.source}`;
  if (assets.lastSignature === sig) return;
  assets.lastSignature = sig;
  const { ctx, canvas, tex } = assets;
  if (!ctx) return;

  const grad = ctx.createLinearGradient(0, 0, canvas.width, canvas.height);
  grad.addColorStop(0, '#042f1e');
  grad.addColorStop(0.55, '#0b192c');
  grad.addColorStop(1, '#1a0b2e');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Nigerian green-white-green accent bar
  ctx.fillStyle = '#008751';
  ctx.fillRect(0, 0, canvas.width, 16);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(canvas.width * 0.33, 0, canvas.width * 0.34, 16);

  ctx.textAlign = 'center';
  ctx.fillStyle = '#00d67d';
  ctx.font = 'bold 26px system-ui, sans-serif';
  ctx.fillText('NAIJABEATS #1 HIT IN ABUJA', canvas.width / 2, 64);

  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 46px system-ui, sans-serif';
  ctx.fillText(top.title.slice(0, 26), canvas.width / 2, 154);

  ctx.fillStyle = '#cbd5e1';
  ctx.font = 'bold 30px system-ui, sans-serif';
  ctx.fillText(`${top.artist} · ${GENRE_META[top.genre].label}`, canvas.width / 2, 212);

  ctx.fillStyle = '#fcd34d';
  ctx.font = 'bold 26px system-ui, sans-serif';
  ctx.fillText(`${top.streams.toLocaleString()} STREAMS`, canvas.width / 2, 272);

  const badge =
    top.source === 'real-upload'
      ? '★ VERIFIED REAL ARTIST ★'
      : top.source === 'ai-studio'
        ? '★ AI STUDIO HIT ★'
        : '★ ABUJA TOP CHARTS ★';
  ctx.fillStyle = top.source === 'real-upload' ? '#6ee7b7' : '#7dd3fc';
  ctx.font = 'bold 22px system-ui, sans-serif';
  ctx.fillText(badge, canvas.width / 2, 336);

  tex.needsUpdate = true;
}

export const MusicBillboard: React.FC<{
  position: [number, number, number];
  rotationY?: number;
}> = ({ position, rotationY = 0 }) => {
  const beats = useNaijaBeats();
  const top = beats.tracks[0] ?? naijaBeats.topTrack();
  const assets = getSharedBillboardAssets();

  useEffect(() => {
    paintBillboard(assets, top);
  }, [assets, top]);

  return (
    <group
      name="music-billboard"
      position={position}
      rotation={[0, rotationY, 0]}
      userData={{ shared: true }}
    >
      <mesh geometry={assets.poleGeo} material={assets.poleMat} position={[0, 3.1, 0]} userData={{ shared: true }} />
      <mesh geometry={assets.frameGeo} material={assets.frameMat} position={[0, 7.1, 0]} userData={{ shared: true }} />
      <mesh geometry={assets.screenGeo} material={assets.screenMat} position={[0, 7.1, 0.16]} userData={{ shared: true }} />
      <mesh
        geometry={assets.screenGeo}
        material={assets.screenMat}
        position={[0, 7.1, -0.16]}
        rotation={[0, Math.PI, 0]}
        userData={{ shared: true }}
      />
    </group>
  );
};

