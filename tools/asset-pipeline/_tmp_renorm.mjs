import sharp from 'sharp';
import { MeshoptEncoder } from 'meshoptimizer';
import { io } from './vehicle-lib.mjs';
const [src, dst, q] = process.argv.slice(2);
const doc = await io.read(src); const t = doc.getRoot().listMaterials()[0].getNormalTexture();
const out = await sharp(Buffer.from(t.getImage())).webp(q.startsWith("nl") ? { nearLossless: true, quality: Number(q.slice(2)), effort: 6 } : { quality: Number(q), effort: 6, smartSubsample: true }).toBuffer();
t.setImage(new Uint8Array(out));
import fs from 'node:fs'; fs.writeFileSync(dst, await io.writeBinary(doc));
console.log(dst, Math.round(out.length / 1024), 'KB normal,', (fs.statSync(dst).size / 1e6).toFixed(2), 'MB file');
