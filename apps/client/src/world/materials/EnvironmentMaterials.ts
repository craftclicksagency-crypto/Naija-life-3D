import * as THREE from 'three';

/**
 * Procedural PBR Texture Generator and Material Cache
 * 
 * Generates lightweight, procedural textures via HTML5 Canvas (100% self-contained,
 * zero external network requests, zero 404 risk, instant load).
 * Materials are cached singletons to minimize WebGL draw calls and mobile memory footprint.
 */

// 1. Asphalt Road Texture (Bituminous aggregate with subtle wear)
export function createAsphaltTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    // Base dark bituminous grey
    ctx.fillStyle = '#1c1f24';
    ctx.fillRect(0, 0, 512, 512);

    // Fine mineral aggregate micro-noise
    const imgData = ctx.getImageData(0, 0, 512, 512);
    const data = imgData.data;
    for (let i = 0; i < data.length; i += 4) {
      const noise = (Math.random() - 0.5) * 22;
      data[i] = Math.max(18, Math.min(48, data[i] + noise));
      data[i + 1] = Math.max(20, Math.min(50, data[i + 1] + noise));
      data[i + 2] = Math.max(22, Math.min(54, data[i + 2] + noise));
    }
    ctx.putImageData(imgData, 0, 0);

    // Subtle faint road wear track streaks along traffic direction
    ctx.fillStyle = 'rgba(255, 255, 255, 0.025)';
    ctx.fillRect(80, 0, 90, 512);
    ctx.fillRect(340, 0, 90, 512);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(2, 16);
  return texture;
}

// 2. Concrete Sidewalk Paver Texture (Large square slabs with joint seams as in Wuse 2 reference)
export function createPaverTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    // Light warm grey concrete base
    ctx.fillStyle = '#6b7280';
    ctx.fillRect(0, 0, 512, 512);

    // Subtle concrete sand micro-grain
    const imgData = ctx.getImageData(0, 0, 512, 512);
    const data = imgData.data;
    for (let i = 0; i < data.length; i += 4) {
      const noise = (Math.random() - 0.5) * 16;
      data[i] = Math.max(80, Math.min(130, data[i] + noise));
      data[i + 1] = Math.max(82, Math.min(132, data[i + 1] + noise));
      data[i + 2] = Math.max(85, Math.min(135, data[i + 2] + noise));
    }
    ctx.putImageData(imgData, 0, 0);

    // 2x2 Square paving slab joint grid lines with recessed bevel shadows
    ctx.strokeStyle = '#374151';
    ctx.lineWidth = 3;
    ctx.beginPath();
    // Border joints
    ctx.strokeRect(0, 0, 512, 512);
    // Center divider joints
    ctx.moveTo(256, 0);
    ctx.lineTo(256, 512);
    ctx.moveTo(0, 256);
    ctx.lineTo(512, 256);
    ctx.stroke();

    // Subtle joint highlight edge
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.12)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(258, 0);
    ctx.lineTo(258, 512);
    ctx.moveTo(0, 258);
    ctx.lineTo(512, 258);
    ctx.stroke();
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(4, 28);
  return texture;
}

// 3. Drainage Cast Iron Grate Texture
export function createDrainGrateTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    // Metal frame
    ctx.fillStyle = '#26292e';
    ctx.fillRect(0, 0, 128, 256);

    // Slotted drainage openings (dark depths)
    ctx.fillStyle = '#0a0b0d';
    const slotHeight = 12;
    const gap = 6;
    for (let y = 8; y < 248; y += slotHeight + gap) {
      ctx.fillRect(10, y, 48, slotHeight);
      ctx.fillRect(70, y, 48, slotHeight);
    }
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  return texture;
}

// 4. Commercial Architectural Metal Panel Texture (horizontal cladding seams)
export function createPanelTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#242a33';
    ctx.fillRect(0, 0, 256, 256);

    // Horizontal architectural panel reveal joints
    ctx.strokeStyle = '#15191f';
    ctx.lineWidth = 2.5;
    for (let y = 0; y <= 256; y += 64) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(256, y);
      ctx.stroke();
    }
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(3, 8);
  return texture;
}

// 5. Realistic Organic Tree Bark Texture
export function createBarkTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#3a2a1d';
    ctx.fillRect(0, 0, 128, 256);

    // Vertical furrowed wood bark streaks
    for (let i = 0; i < 40; i++) {
      const x = Math.random() * 128;
      const w = 2 + Math.random() * 4;
      ctx.fillStyle = Math.random() > 0.5 ? '#241a12' : '#4d3928';
      ctx.fillRect(x, 0, w, 256);
    }
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(1, 4);
  return texture;
}

// 6. Foliage Canopy Texture (multi-tone layered leaves)
export function createFoliageTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#1e5e24';
    ctx.fillRect(0, 0, 256, 256);

    // Dense organic leaf dabs with sunlight variations
    for (let i = 0; i < 300; i++) {
      const x = Math.random() * 256;
      const y = Math.random() * 256;
      const r = 4 + Math.random() * 8;
      const shade = Math.random();
      ctx.fillStyle = shade > 0.6 ? '#2e7d32' : shade > 0.3 ? '#388e3c' : '#1b5e20';
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(2, 2);
  return texture;
}

/**
 * Singleton Material Library (reused across all scene meshes for batching efficiency)
 */
class EnvironmentMaterialManager {
  /** Materials with a drawn texture: made when first asked for, so starting the game does not wait for them. */
  private made: Record<string, THREE.MeshStandardMaterial> = {};
  private once(name: string, make: () => THREE.MeshStandardMaterial) {
    return (this.made[name] ??= make());
  }
  get asphaltMaterial() {
    return this.once('asphaltMaterial', () => new THREE.MeshStandardMaterial({
      map: createAsphaltTexture(),
      roughness: 0.92,
      metalness: 0.05,
    }));
  }
  get paverMaterial() {
    return this.once('paverMaterial', () => new THREE.MeshStandardMaterial({
      map: createPaverTexture(),
      roughness: 0.86,
      metalness: 0.05,
    }));
  }
  get drainGrateMaterial() {
    return this.once('drainGrateMaterial', () => new THREE.MeshStandardMaterial({
      map: createDrainGrateTexture(),
      roughness: 0.65,
      metalness: 0.75,
    }));
  }
  get commercialPanelMaterial() {
    return this.once('commercialPanelMaterial', () => new THREE.MeshStandardMaterial({
      map: createPanelTexture(),
      roughness: 0.45,
      metalness: 0.35,
    }));
  }
  get barkMaterial() {
    return this.once('barkMaterial', () => new THREE.MeshStandardMaterial({
      map: createBarkTexture(),
      roughness: 0.88,
    }));
  }
  get foliageMaterial() {
    return this.once('foliageMaterial', () => new THREE.MeshStandardMaterial({
      map: createFoliageTexture(),
      roughness: 0.78,
      // Slightly brighter mid-green so canopy reads well in full daylight
      color: '#3d9443',
    }));
  }


  // Architectural Materials
  public residentialPlasterMat: THREE.MeshStandardMaterial;
  public residentialTrimMat: THREE.MeshStandardMaterial;
  public darkStoneBaseMat: THREE.MeshStandardMaterial;
  public tintedGlassMat: THREE.MeshStandardMaterial;
  public windowFrameMat: THREE.MeshStandardMaterial;
  public metalRailingMat: THREE.MeshStandardMaterial;
  public woodLouvreMat: THREE.MeshStandardMaterial;

  // Interior warmth hint plane (behind storefront glass)
  public interiorWarmMat: THREE.MeshStandardMaterial;

  // Kerb stone materials
  public whiteKerbMat: THREE.MeshStandardMaterial;
  public blackKerbMat: THREE.MeshStandardMaterial;

  // Drainage concrete trough
  public drainConcreteMat: THREE.MeshStandardMaterial;

  constructor() {
    // Road & Pavement
    this.drainConcreteMat = new THREE.MeshStandardMaterial({
      color: '#474d56',
      roughness: 0.92,
    });

    // Commercial Cladding
    // Residential Architecture
    this.residentialPlasterMat = new THREE.MeshStandardMaterial({
      color: '#ebe5dc', // Warm off-white limestone plaster from reference
      roughness: 0.88,
    });

    this.residentialTrimMat = new THREE.MeshStandardMaterial({
      color: '#ded6ca',
      roughness: 0.85,
    });

    this.darkStoneBaseMat = new THREE.MeshStandardMaterial({
      color: '#5b544b', // Basalt/granite plinth
      roughness: 0.9,
    });

    // Tinted glass: dark teal-blue tint, physically plausible transparency feel.
    // Opacity < 1 requires transparent:true; kept at 0.82 so glass reads as glass
    // while still obscuring interior details (acceptable for a street-level view).
    this.tintedGlassMat = new THREE.MeshStandardMaterial({
      color: '#1e3a4a',   // Dark teal tint — references commercial glazing in Wuse 2
      roughness: 0.06,
      metalness: 0.55,
      transparent: true,
      opacity: 0.82,
    });

    // Warm interior ambient glow plane (placed just inside storefront glass)
    this.interiorWarmMat = new THREE.MeshStandardMaterial({
      color: '#f5e4c0',   // Warm cream / tungsten interior colour
      roughness: 0.95,
      emissive: new THREE.Color('#8c6a28'),
      emissiveIntensity: 0.18,
    });

    this.windowFrameMat = new THREE.MeshStandardMaterial({
      color: '#1a1f26',
      roughness: 0.35,
      metalness: 0.8,
    });

    this.metalRailingMat = new THREE.MeshStandardMaterial({
      color: '#16191d',
      roughness: 0.25,
      metalness: 0.85,
    });

    this.woodLouvreMat = new THREE.MeshStandardMaterial({
      color: '#785233',
      roughness: 0.75,
    });

    // Kerbs
    this.whiteKerbMat = new THREE.MeshStandardMaterial({
      color: '#f8fafc',
      roughness: 0.7,
    });

    this.blackKerbMat = new THREE.MeshStandardMaterial({
      color: '#181a1d',
      roughness: 0.7,
    });

    // Vegetation
  }
}

export const envMaterials = new EnvironmentMaterialManager();
