import { Component, createContext, Suspense, useContext, useLayoutEffect, useMemo, useRef, type ReactNode } from 'react';
import { useFrame } from '@react-three/fiber';
import { useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import type { BodyTypeId, CharacterLikeness } from '@naija-life/shared';
import { findOutfit, type EquippedClothes, type StoreGarment } from '../wardrobe/catalogue';

export const CharacterAppearanceContext = createContext<{
  assetId?: string;
  gender?: BodyTypeId;
  likeness?: CharacterLikeness;
}>({});

const point = (x: number, y: number, z = 0) => new THREE.Vector3(x, y, z);
const smooth = (start: number, end: number, x: number) => THREE.MathUtils.smoothstep(x, start, end);
const lerp = THREE.MathUtils.lerp;
const boneName = (name: string) => name.replace(/^mixamorig\d*:?/i, '');
type BodyFrame = ReturnType<typeof bodyFrame>;
type Side = 'Left' | 'Right';
const sides: Side[] = ['Left', 'Right'];

function mainMesh(root: THREE.Object3D) {
  const candidates: THREE.SkinnedMesh[] = [];
  root.traverse(node => {
    const mesh = node as THREE.SkinnedMesh;
    if (mesh.isSkinnedMesh && mesh.geometry.getAttribute('position')) candidates.push(mesh);
  });
  return candidates.sort((a, b) => b.geometry.attributes.position.count - a.geometry.attributes.position.count)[0];
}

function bodyFrame(mesh: THREE.SkinnedMesh, model?: string) {
  const binding = mesh.bindMatrix.clone().invert();
  const names = mesh.skeleton.bones.map(bone => boneName(bone.name));
  const joints = new Map(names.map((name, index) => {
    const origin = point(0, 0).setFromMatrixPosition(mesh.skeleton.boneInverses[index].clone().invert()).applyMatrix4(binding);
    return [name, origin];
  }));
  const hip = joints.get('Hips') ?? point(0, .96);
  const head = joints.get('Head') ?? point(0, 1.58);
  const neck = joints.get('Neck') ?? head.clone().lerp(hip, .1);
  const shirtHems: Record<string,number> = {
    musician_star:.901,business_mogul:.889,politician_agbada:.927,
    amara:1.13,zara:1.025,woman_ankara:.88,woman_muslim:.87,ankara_elegance:.87,
    street_guy:.915,rider:.925,
  };
  // The uploaded character's seam, rather than the height of its hip joint.
  const waist = (model ? shirtHems[model] : undefined) ?? hip.y - .045;
  const arms = Object.fromEntries(sides.map(side => [
    side,
    [joints.get(side+'Arm'), joints.get(side+'ForeArm'), joints.get(side+'Hand')] as const,
  ])) as Record<Side, readonly [THREE.Vector3 | undefined, THREE.Vector3 | undefined, THREE.Vector3 | undefined]>;
  const legs = Object.fromEntries(sides.map(side => [
    side,
    [joints.get(side+'UpLeg'), joints.get(side+'Leg'), joints.get(side+'Foot')] as const,
  ])) as typeof arms;
  const shoulderWidth = Math.abs((arms.Left[0]?.x ?? .20) - (arms.Right[0]?.x ?? -.20));
  const cuffs = {
    Left: Math.max(.10, (legs.Left[2]?.y ?? .10) - .038),
    Right: Math.max(.10, (legs.Right[2]?.y ?? .10) - .038),
  };
  return { names, joints, hip, head, neck, waist, arms, legs, shoulderWidth, cuffs };
}

/** Softly adjust just the original head geometry when a player chooses a selfie scan. */
export function FaceShape({root}: {root: THREE.Object3D}) {
  const { likeness } = useContext(CharacterAppearanceContext);
  const features = likeness?.features;
  useLayoutEffect(() => {
    if (!features) return;
    const mesh = mainMesh(root);
    if (!mesh) return;
    const original = mesh.geometry;
    const frame = bodyFrame(mesh);
    const geometry = original.clone();
    const p = geometry.attributes.position;
    geometry.computeBoundingBox();
    const height = Math.max(.12, (geometry.boundingBox?.max.y ?? frame.head.y + .2) - frame.neck.y);
    const start = frame.neck.y + height * .10;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i)-frame.head.x, y = p.getY(i), z = p.getZ(i)-frame.head.z;
      if (y < start || z < -.035 || Math.abs(x) > height * .54) continue;
      const t = (y - frame.neck.y) / height;
      const weight = (centre: number, span: number) => Math.max(0, 1-Math.abs(t-centre)/span);
      const face = smooth(-.035,.065,z);
      const changes = (features.width - 1) * weight(.48,.4) + (features.jaw - 1) * weight(.27,.17) +
        (features.eyes - 1) * weight(.55,.10) + (features.nose - 1) * weight(.42,.08) * (1-Math.min(1,Math.abs(x)/.055)) +
        (features.mouth - 1) * weight(.33,.08);
      p.setXYZ(i, frame.head.x + x * (1 + changes*face), y - (features.chin-1)*height*.15*weight(.20,.12)*face, frame.head.z + z);
    }
    geometry.computeVertexNormals();
    mesh.geometry = geometry;
    return () => {
      if (mesh.geometry === geometry) mesh.geometry = original;
      geometry.dispose();
    };
  }, [root, features]);
  return null;
}

function vertexBand(mesh: THREE.SkinnedMesh, i: number, names: string[]) {
  const ids = mesh.geometry.attributes.skinIndex, weights = mesh.geometry.attributes.skinWeight;
  let arm = 0, hand = 0, head = 0;
  if (ids && weights) {
    for (let j = 0; j < 4; j++) {
      const name = names[ids.getComponent(i,j)] ?? '';
      const w = weights.getComponent(i,j);
      if (/Arm|Shoulder/.test(name)) arm += w;
      if (/Hand/.test(name)) hand += w;
      if (/Head|Neck/.test(name)) head += w;
    }
  }
  return { arm, hand, head };
}

function hideOriginalClothes(mesh: THREE.SkinnedMesh, frame: BodyFrame, top: boolean, bottom: boolean, assetId?: string) {
  const geometry = mesh.geometry.clone();
  const p = geometry.attributes.position;
  const index = geometry.index;
  const mask = new Uint8Array(p.count);
  const colourBoundary = frame.waist;
  const sample = colourSampler(mesh);
  const musician = assetId === 'musician_star';
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const side = x >= frame.hip.x ? 'Left' : 'Right';
    const bands = vertexBand(mesh, i, frame.names);
    const [,elbow,wrist] = frame.arms[side];
    const beyondWrist = wrist && elbow
      ? ((x-wrist.x)*(wrist.x-elbow.x) + (y-wrist.y)*(wrist.y-elbow.y) + (z-wrist.z)*(wrist.z-elbow.z)) /
        Math.max(.001, wrist.distanceTo(elbow))
      : 0;
    const [r,g,b] = sample(i);
    const isSkin = r > 1.14*g && g > 1.031*b && r > 40 && r < 235;
    const onHand = bands.hand > .48 && (beyondWrist > .025 || beyondWrist > -.035 && isSkin);
    const centreWidth = Math.abs(x-frame.hip.x);
    const central = centreWidth < frame.shoulderWidth*.77;
    const neck = centreWidth < frame.shoulderWidth*.265 && y > frame.neck.y-.055 && isSkin ||
      y > frame.head.y + .004 && bands.head > .32;
    // Keep the original dark cargo waistband when replacing Chidi's zip jacket.
    const trouserWaist = musician && y < colourBoundary + .095 && Math.max(r,g,b) < 84 && Math.max(r,g,b)-Math.min(r,g,b) < 19;
    const hem = musician ? colourBoundary-.044 : colourBoundary;
    const torso = central && y >= hem && !neck && !trouserWaist;    const sleeve = bands.arm + bands.hand > .43 && y > frame.waist-.12 && !onHand && !neck;
    if (top && (torso || sleeve)) mask[i] = 1;
    if (bottom && y < colourBoundary && y >= frame.cuffs[side] && !sleeve && !onHand) mask[i] = 1;
  }
  const ix = [];
  for (let i = 0; i < (index?.count ?? p.count); i += 3) {
    const tri = [0,1,2].map(offset => index ? index.getX(i+offset) : i+offset);
    if (tri.reduce((count,v) => count+mask[v],0) < 2) ix.push(...tri);
  }
  geometry.setIndex(ix);
  return geometry;
}

function segment(from: THREE.Vector3, to: THREE.Vector3, p: THREE.Vector3) {
  const direction = to.clone().sub(from);
  const t = p.clone().sub(from).dot(direction) / Math.max(.0001, direction.lengthSq());
  const offset = p.clone().sub(from).addScaledVector(direction, -t);
  return { direction, t, offset };
}

function buildLimb(source: readonly [THREE.Vector3,THREE.Vector3,THREE.Vector3],
  target: NonNullable<BodyFrame['arms']['Left']>, width: number) {
  const [a,b,c] = source, [u,v,w] = target;
  if (!u || !v || !w) return (p: THREE.Vector3) => p.clone();
  const links = [[a,b,u,v],[b,c,v,w]] as const;
  const rotations = links.map(([sa,sb,ta,tb])=>new THREE.Quaternion().setFromUnitVectors(
    sb.clone().sub(sa).normalize(),tb.clone().sub(ta).normalize()));
  return (p: THREE.Vector3) => {
    const first = segment(a,b,p);
    const second = segment(b,c,p);
    const q1 = u.clone().lerp(v,first.t).add(first.offset.multiplyScalar(width).applyQuaternion(rotations[0]));
    const q2 = v.clone().lerp(w,second.t).add(second.offset.multiplyScalar(width).applyQuaternion(rotations[1]));
    return q1.lerp(q2,smooth(.78,1.16,first.t));
  };
}

const preferredWaists = [.99, 1.008, 1.012, .907, .993, .986, 1.047, 1.084, 1.067];
function garmentGeometry(template: THREE.SkinnedMesh, frame: BodyFrame, item: StoreGarment) {
  const geometry = template.geometry.clone();
  const p = geometry.attributes.position;
  const sample = Number(item.id.split('_').at(-1));
  const waist = preferredWaists[sample-1];
  const sourceNames = template.skeleton.bones.map(bone=>boneName(bone.name));
  const nameToIndex = new Map(frame.names.map((name,i)=>[name,i]));
  const hipId = nameToIndex.get('Hips') ?? 0;
  const length = (frame.neck.y-frame.waist)/.52;
  const width = THREE.MathUtils.clamp(frame.shoulderWidth/.412,.70,1.14);
  const arms = Object.fromEntries(sides.map(side => {
    const sign = side==='Left'?1:-1;
    return [side,buildLimb([point(sign*.206,1.477),point(sign*.278,1.197),point(sign*.306,.945,.035)],frame.arms[side],width)];
  })) as Record<Side,(p:THREE.Vector3)=>THREE.Vector3>;
  const legs = Object.fromEntries(sides.map(side => {
    const sign = side==='Left'?1:-1;
    return [side,buildLimb([point(sign*.106,.956),point(sign*.106,.516),point(sign*.106,.107)],frame.legs[side],width)];
  })) as typeof arms;
  const minAt = {Left:Infinity,Right:Infinity};
  if (item.slot==='bottom') {
    for(let i=0;i<p.count;i++){
      const side=p.getX(i)>=0?'Left':'Right';
      minAt[side]=Math.min(minAt[side],p.getY(i));
    }
  }
  const indices = new Uint16Array(p.count*4), weights = new Float32Array(p.count*4);
  const js = template.geometry.attributes.skinIndex, ws = template.geometry.attributes.skinWeight;
  for (let i=0;i<p.count;i++) {
    const pos = point(p.getX(i),p.getY(i),p.getZ(i));
    const side = pos.x>=0?'Left':'Right';
    const band = vertexBand(template,i,sourceNames);
    const y = item.slot==='top'
      ? lerp(frame.waist-.038,frame.neck.y+.030,(pos.y-waist)/Math.max(.4,1.56-waist))
      : frame.waist+.028+(pos.y-waist)*length;
    const core = point(pos.x*width+frame.hip.x,y,pos.z*width+frame.hip.z);
    let fitted = core;
    if (item.slot==='top') {
      const edge = smooth(.167,.264,Math.abs(pos.x))*smooth(.14,.73,band.arm+band.hand);
      fitted = core.clone().lerp(arms[side](pos),edge);
    } else {
      const leg = legs[side](pos);
      leg.x = lerp(frame.legs[side][1]?.x ?? 0,leg.x,.89);
      const cuff = item.shorts ? (frame.legs[side][1]?.y ?? .50)+.036 : frame.cuffs[side]-.056;
      // Align the garment hem to the original ankle (or knee for shorts).
      const min=minAt[side];
      leg.y = lerp(cuff,frame.waist+.019,THREE.MathUtils.clamp((pos.y-min)/(waist-min),-.05,1.06));
      fitted = core.clone().lerp(leg,1-smooth(.79,waist,pos.y));
    }
    p.setXYZ(i,fitted.x,fitted.y,fitted.z);

    const mapped = new Map<number,number>();
    for(let j=0;j<4;j++){
      const name = sourceNames[js.getComponent(i,j)] ?? 'Hips';
      let target = nameToIndex.get(name) ?? hipId;
      if (item.slot==='top' && (name==='Hips'||name.includes('Leg')||name.includes('Foot'))) {
        target = nameToIndex.get(pos.y>waist+.1?'Spine':'Hips') ?? hipId;
      } else if (item.slot==='bottom' && (name.includes('Arm')||name.includes('Hand')||name==='Head')) {
        target = hipId;
      }
      mapped.set(target,(mapped.get(target)??0)+ws.getComponent(i,j));
    }
    [...mapped].forEach(([index,w],j)=>{indices[i*4+j]=index;weights[i*4+j]=w;});
  }
  geometry.setAttribute('skinIndex',new THREE.Uint16BufferAttribute(indices,4));
  geometry.setAttribute('skinWeight',new THREE.Float32BufferAttribute(weights,4));
  geometry.computeVertexNormals();
  return geometry;
}

function colourSampler(mesh: THREE.SkinnedMesh) {
  const material = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
  const image = (material as THREE.MeshStandardMaterial).map?.image;
  const uv = mesh.geometry.attributes.uv;
  if (image && uv) {
    try {
      const canvas=document.createElement('canvas');
      canvas.width=canvas.height=256;
      const ctx=canvas.getContext('2d', {willReadFrequently:true})!;
      ctx.drawImage(image,0,0,256,256);
      const data=ctx.getImageData(0,0,256,256).data;
      return (i: number)=> {
        const offset=(Math.min(255,Math.max(0,Math.floor(uv.getY(i)*256)))*256 +
          Math.min(255,Math.max(0,Math.floor(uv.getX(i)*256))))*4;
        return [data[offset],data[offset+1],data[offset+2]] as const;
      };
    } catch { /* No readable albedo map. */ }
  }
  return () => [125,84,65] as const;
}

function pickSkinColour(mesh: THREE.SkinnedMesh, frame: BodyFrame) {
  const sample = colourSampler(mesh);
  const { position } = mesh.geometry.attributes;
  const colours = [];
  for(let i=0;i<position.count;i+=3) {
    if (Math.abs(position.getX(i)-frame.head.x)>.077 || position.getZ(i)<frame.head.z+.047 ||
      position.getY(i)<frame.head.y+.012 || position.getY(i)>frame.head.y+.108) continue;
    const [r,g,b]=sample(i);
    if(r>g*1.09&&g>b*1.035&&r>43&&r<224) colours.push([r,g,b]);
  }
  colours.sort((a,b)=>a[0]-b[0]);
  const tone=colours[Math.floor(colours.length*.58)] ?? [117,73,52];
  return new THREE.Color().setRGB(tone[0]/255,tone[1]/255,tone[2]/255,THREE.SRGBColorSpace);
}

/** Support between two original clothing edges where the source mesh has no underlying body. */
function supportGeometry(frame: BodyFrame, neck: boolean) {
  const g = neck
    ? new THREE.CylinderGeometry(frame.shoulderWidth*.125,frame.shoulderWidth*.175,frame.head.y-frame.neck.y+.115,20,3)
    : new THREE.CylinderGeometry(frame.shoulderWidth*.39,frame.shoulderWidth*.43,.235,20,3);
  g.scale(1,1,neck?.86:.62);
  const centre = neck ? frame.neck.clone().lerp(frame.head,.42) : frame.hip.clone();
  centre.y = neck ? (frame.neck.y+frame.head.y)*.5-.030 : frame.waist-.042;
  g.translate(centre.x,centre.y,centre.z);
  const n = g.attributes.position.count;
  const bones = new Uint16Array(n*4), weights = new Float32Array(n*4);
  const first = Math.max(0,frame.names.indexOf(neck?'Spine2':'Hips'));
  const second = Math.max(0,frame.names.indexOf(neck?'Head':'Spine'));
  for(let i=0;i<n;i++){
    const y = g.attributes.position.getY(i);
    const blend = neck ? smooth(frame.neck.y-.07,frame.head.y+.045,y) : smooth(frame.waist-.06,frame.waist+.068,y)*.58;
    bones[i*4]=first; bones[i*4+1]=second;
    weights[i*4]=1-blend; weights[i*4+1]=blend;
  }
  g.setAttribute('skinIndex',new THREE.Uint16BufferAttribute(bones,4));
  g.setAttribute('skinWeight',new THREE.Float32BufferAttribute(weights,4));
  return g;
}

/** Continuous low-poly skin fitted under short sleeves and shorts. The original hands and shoes stay attached. */
function exposedLimb(frame: BodyFrame, side: Side, arm: boolean) {
  const [start, joint, end]= (arm?frame.arms:frame.legs)[side];
  if(!start||!joint||!end) return null;
  const labels=arm ? ['Arm','ForeArm','Hand'] : ['UpLeg','Leg','Foot'];
  const boneIds=labels.map(label=>Math.max(0,frame.names.indexOf(side+label)));
  const foreLength=joint.distanceTo(end);
  const scale=THREE.MathUtils.clamp(frame.shoulderWidth/.402,.7,1.1);
  const rings = arm
    ? [[.22,.063],[.42,.059],[.65,.054],[.89,.046],[1,.043],[1.22,.046],[1.5,.040],[1.76,.033],[1.98,.031],[2.12,.031]]
    : [[.74,.063],[.89,.058],[1,.054],[1.20,.058],[1.44,.055],[1.64,.045],[1.83,.036],[2.05,.033]];
  const positions:number[]=[],indices:number[]=[],weights:number[]=[],faces:number[]=[];
  const segments=16;
  for(let i=0;i<rings.length;i++){
    const [t,r]=rings[i];
    const along=(t<=1?joint.clone().sub(start):end.clone().sub(joint)).normalize();
    const origin=t<=1?start.clone().lerp(joint,t):joint.clone().lerp(end,t-1);
    if(t>2)origin.addScaledVector(along,Math.min(.015,foreLength*.03));
    const radial=point(0,0,1).addScaledVector(along,-along.z).normalize();
    const second=along.clone().cross(radial);
    const middle=smooth(.78,1.19,t),tip=smooth(1.75,2.06,t);
    for(let j=0;j<segments;j++){
      const a=2*Math.PI*j/segments;
      const local=origin.clone().addScaledVector(radial,r*scale*Math.cos(a)*.83).addScaledVector(second,r*scale*Math.sin(a));
      positions.push(...local.toArray());indices.push(...boneIds,0);
      weights.push(1-middle,middle*(1-tip),middle*tip,0);
      if(i>0){
        const v=i*segments+j,u=(i-1)*segments+j,next=(j+1)%segments-j;
        faces.push(u,v,u+next,v,v+next,u+next);
      }
    }
  }
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  g.setAttribute('skinIndex',new THREE.Uint16BufferAttribute(indices,4));
  g.setAttribute('skinWeight',new THREE.Float32BufferAttribute(weights,4));
  g.setIndex(faces);
  g.computeVertexNormals();
  return g;
}

function ModularClothes({root, items, opacity, assetId}: {
  root: THREE.Object3D;
  items: StoreGarment[];
  assetId?: string;
  opacity?: () => number;
}) {
  const urls = useMemo(()=>items.map(item=>item.asset.url!),[items]);
  const models = useGLTF(urls);
  const fading = useRef<THREE.Material[]>([]);
  useFrame(() => {
    if (!opacity) return;
    const alpha = opacity();
    for (const material of fading.current) {
      material.opacity = alpha;
      material.depthWrite = alpha >= .99;
    }
  });
  const top = items.find(item=>item.slot==='top');
  const bottom = items.find(item=>item.slot==='bottom');
  useLayoutEffect(()=>{
    const mesh=mainMesh(root);
    if(!mesh)return;
    const templates=models.map(model=>mainMesh(model.scene));
    if(templates.some(m=>!m))return;
    const frame=bodyFrame(mesh,assetId);
    const original=mesh.geometry;
    const prepared=hideOriginalClothes(mesh,frame,Boolean(top),Boolean(bottom),assetId);
    const pieces: THREE.SkinnedMesh[]=[];
    const materials = new Map<THREE.Material, THREE.Material>();
    function bind(geometry: THREE.BufferGeometry, material: THREE.Material|THREE.Material[], name:string) {
      function own(original: THREE.Material) {
        if (!opacity) return original;
        let mat = materials.get(original);
        if (!mat) {
          mat = original.clone();
          mat.transparent = true;
          materials.set(original, mat);
        }
        return mat;
      }
      const piece=new THREE.SkinnedMesh(geometry,Array.isArray(material)?material.map(own):own(material));
      piece.name=name;
      piece.castShadow=true;
      piece.receiveShadow=true;
      piece.frustumCulled=false;
      mesh!.add(piece);
      piece.bind(mesh!.skeleton,mesh!.bindMatrix);
      pieces.push(piece);
    }
    items.forEach((item,index)=>{
      const source=templates[index];
      bind(garmentGeometry(source,frame,item),source.material,'wardrobe-'+item.id);
    });
    let skin:THREE.MeshStandardMaterial|undefined;
    let waist:THREE.MeshStandardMaterial|undefined;
    if (top || bottom?.shorts) skin=new THREE.MeshStandardMaterial({color:pickSkinColour(mesh,frame),roughness:.88,side:THREE.DoubleSide});
    if (top && skin) {
      bind(supportGeometry(frame,true),skin,'neck-support');
      if (!bottom) {
        const base = assetId==='woman_ankara'||assetId==='ankara_elegance' ? '#383343' : assetId==='amara'||assetId==='woman_muslim' ? '#173f31' : assetId==='zara' ? '#582436' : '#211f20';
        waist=new THREE.MeshStandardMaterial({color:base,roughness:.94});
        bind(supportGeometry(frame,false),waist,'waist-support');
      }
    }
    if(skin && (top?.shortSleeves || bottom?.shorts)){
      for(const side of sides)for(const arm of [true,false]){
        if(arm?!top?.shortSleeves:!bottom?.shorts)continue;
        const geometry=exposedLimb(frame,side,arm);
        if(geometry)bind(geometry,skin,arm?'upper-skin':'lower-skin');
      }
    }
    fading.current = [...materials.values()];
    mesh.geometry=prepared;
    return ()=>{
      if(mesh.geometry===prepared)mesh.geometry=original;
      prepared.dispose();
      pieces.forEach(piece=>{piece.removeFromParent();piece.geometry.dispose();});
      skin?.dispose();
      waist?.dispose();
      fading.current.forEach(material=>material.dispose());
      fading.current = [];
    };
  },[root,models,items,top,bottom,opacity,assetId]);
  return null;
}

class GarmentBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() { return this.state.failed ? null : this.props.children; }
}

export function GarmentLayer({root, equipped, opacity, assetId}: {root: THREE.Object3D; equipped: EquippedClothes; opacity?: () => number; assetId?: string}) {
  const items=useMemo(()=>[equipped.top,equipped.bottom].flatMap(id=>{
    const item=id ? findOutfit(id) : undefined;
    return item ? [item] : [];
  }),[equipped.top,equipped.bottom]);
  if (!items.length) return null;
  return <GarmentBoundary key={items.map(item=>item.id).join('/')}>
    <Suspense fallback={null}><ModularClothes root={root} items={items} opacity={opacity} assetId={assetId} /></Suspense>
  </GarmentBoundary>;
}
