// Bake the uploaded trees to crossed depth slices. Each texel comes from the
// original mesh and its base colour UVs. Six vertical layers plus a view from
// above preserve depth at street level, while distant trees use two projections.
import fs from 'node:fs';
import sharp from 'sharp';

const dir = 'assets/models/trees/';
const out = 'apps/client/public/models/trees/';
fs.mkdirSync(out,{recursive:true});
const size = 512, width = size * 3;
const models = { Detailed:'pine', Solitary_Palm:'palm', Solitary_Pine:'conifer', tall_urban:'urban' };
for (const [pattern,id] of Object.entries(models)) {
  const src = fs.readFileSync(dir + fs.readdirSync(dir).find(f => f.includes(pattern)));
  // Read interleaving-free Meshy buffers in place (up to 10 million vertices).
  const end = 20 + src.readUInt32LE(12);
  const gltf = JSON.parse(src.toString('utf8',20,end));
  const view = i => {
    const v = gltf.bufferViews[i];
    if (v.byteStride) throw Error('Expected tightly packed source data');
    return src.subarray(end+8+(v.byteOffset||0),end+8+(v.byteOffset||0)+v.byteLength);
  };
  const array = i => {
    const a = gltf.accessors[i], b = view(a.bufferView);
    const Type = {5125:Uint32Array,5123:Uint16Array,5126:Float32Array}[a.componentType];
    return new Type(b.buffer,b.byteOffset+(a.byteOffset||0),a.count*({SCALAR:1,VEC2:2,VEC3:3}[a.type]));
  };
  const p = gltf.meshes[0].primitives[0], pos = array(p.attributes.POSITION);
  const uv = array(p.attributes.TEXCOORD_0), idx = array(p.indices);
  const tex = gltf.materials[p.material].pbrMetallicRoughness.baseColorTexture.index;
  const {data,info} = await sharp(view(gltf.images[gltf.textures[tex].source].bufferView)).removeAlpha().raw().toBuffer({resolveWithObject:true});
  const {min,max} = gltf.accessors[p.attributes.POSITION];
  const unit = (size-8)/(max[1]-min[1]);
  let sx=0,sz=0,n=0;
  for (let i=0;i<pos.length;i+=3) if (pos[i+1]<min[1]+.05) {
    sx+=pos[i]; sz+=pos[i+2]; n++;
  }
  for (let i=0;i<pos.length;i+=3) {
    pos[i] = size/2 + unit*(pos[i]-sx/n);
    pos[i+1] = 4+unit*(pos[i+1]-min[1]);
    pos[i+2] = size/2 + unit*(pos[i+2]-sz/n);
  }
  const rgba = Buffer.alloc(width*width*4);
  const zbuf = new Float32Array(width*width).fill(-Infinity);
  for (let axis=0;axis<3;axis++) {
    const x = axis===1 ? 2 : 0, y = axis===2 ? 2 : 1, z = 3-x-y;
    for(let i=0;i<idx.length;i+=3) {
      const a=3*idx[i], b=3*idx[i+1], c=3*idx[i+2];
      const ax=pos[a+x], ay=pos[a+y], bx=pos[b+x], by=pos[b+y], cx=pos[c+x], cy=pos[c+y];
      const den=(by-cy)*(ax-cx)+(cx-bx)*(ay-cy);
      if (Math.abs(den)<1e-7) continue;
      const x1=Math.min(size-1,Math.max(ax,bx,cx)), y1=Math.min(size-1,Math.max(ay,by,cy));
      const x0=Math.max(0,Math.ceil(Math.min(ax,bx,cx)));
      for(let v=Math.max(0,Math.ceil(Math.min(ay,by,cy)));v<=y1;v++) for(let u=x0;u<=x1;u++){
        const f=((by-cy)*(u-cx)+(cx-bx)*(v-cy))/den;
        const g=((cy-ay)*(u-cx)+(ax-cx)*(v-cy))/den;
        const h=1-f-g;
        if(f<0||g<0||h<0) continue;
        const d=f*pos[a+z]+g*pos[b+z]+h*pos[c+z];
        if(axis===2 && d<.32*size) continue;
        const slice=axis===2 ? 0 : d<size*.38 ? 0 : d>size*.62 ? 2 : 1;
        const pixel=(axis*size+size-1-v)*width+u+slice*size;
        if(d<=zbuf[pixel]) continue;
        const s=f*uv[2*idx[i]]+g*uv[2*idx[i+1]]+h*uv[2*idx[i+2]];
        const t=f*uv[2*idx[i]+1]+g*uv[2*idx[i+1]+1]+h*uv[2*idx[i+2]+1];
        const at=(Math.min(info.height-1,Math.max(0,Math.floor(t*info.height)))*info.width+Math.min(info.width-1,Math.max(0,Math.floor(s*info.width))))*3;
        zbuf[pixel]=d;
        for(let j=0;j<3;j++) rgba[pixel*4+j]=data[at+j];
        rgba[pixel*4+3]=255;
      }
    }
  }
  for(let axis=0;axis<2;axis++) for(let i=0;i<size;i++) for(let j=0;j<size;j++){
    const dest=(2*size+i)*width+(1+axis)*size+j;
    for(let k=2;k>=0;k--){
      const from=(axis*size+i)*width+k*size+j;
      if(rgba[from*4+3]) { rgba.writeUInt32LE(rgba.readUInt32LE(from*4),dest*4); break; }
    }
  }
  await sharp(rgba,{raw:{width,height:width,channels:4}}).webp({quality:87}).toFile(out+id+'.webp');
  console.log(id,idx.length/3,'triangles baked');
}
