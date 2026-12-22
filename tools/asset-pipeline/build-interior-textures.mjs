// Run from the repository root: node tools/asset-pipeline/build-interior-textures.mjs [download folder]
//
// Floor and wall textures for the rooms inside Wuse II's places (world/wuse2/interiors/roomTextures.ts), from Poly Haven
// (CC0 1.0: any use, no attribution needed; the authors are recorded anyway). The download folder (default
// .local/downloads/polyhaven-textures, made by its get.mjs through the public Poly Haven API: one folder per texture with its 1k
// colour map Diffuse.jpg and its info.json) is only read. Each texture becomes
//   apps/client/public/textures/interior/<id>.webp   the colour map, 512 px, tiling
// and apps/client/public/textures/interior/LICENCES.json records each: name, authors, licence, source page, and the size in
// metres one tile shows (Poly Haven's measured dimensions), which the game tiles it by.
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

const SRC = process.argv[2] ?? '../../downloads/polyhaven-textures', OUT = 'apps/client/public/textures/interior', PX = 512;
const IDS = ['laminate_floor_02', 'wood_floor', 'floor_tiles_06', 'painted_plaster_wall'];
fs.mkdirSync(OUT, { recursive: true });
const record = [];
for (const id of IDS) {
  const dir = path.join(SRC, id), info = JSON.parse(fs.readFileSync(path.join(dir, 'info.json'), 'utf8'));
  const buf = await sharp(path.join(dir, 'Diffuse.jpg')).resize(PX, PX, { kernel: 'lanczos3' }).webp({ quality: 80 }).toBuffer();
  fs.writeFileSync(`${OUT}/${id}.webp`, buf);
  const tile = Math.round(((info.dimensions?.[0] ?? 2000) / 1000) * 100) / 100;
  record.push({ id, name: info.name, authors: Object.keys(info.authors ?? {}), licence: 'CC0 1.0', source: `https://polyhaven.com/a/${id}`, tileMetres: tile, kb: Math.round(buf.length / 1024) });
  console.log(id, `${Math.round(buf.length / 1024)} KB`, `tile ${tile} m`);
}
fs.writeFileSync(`${OUT}/LICENCES.json`, JSON.stringify({ note: 'Poly Haven textures, CC0 1.0 (public domain dedication). Made by tools/asset-pipeline/build-interior-textures.mjs. tileMetres: the width one repeat shows.', textures: record }, null, 1));
