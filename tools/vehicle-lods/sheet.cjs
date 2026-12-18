// contact sheet: rows = views, columns = levels; crop box x,y,w,h on the 1600x720 render
const sharp = require('sharp');
const [dir, id, out, views, levels, crop] = process.argv.slice(2);
(async () => {
  const V = views.split(','), L = levels.split(','), [cx, cy, cw, ch] = (crop ?? '400,60,800,560').split(',').map(Number);
  const w = Math.round(1680 / L.length), h = Math.round(w * ch / cw), comp = [];
  for (const [r, v] of V.entries()) for (const [c, l] of L.entries())
    comp.push({ input: await sharp(`${dir}/${id}-${v}-${l}.png`).extract({ left: cx, top: cy, width: cw, height: ch }).resize(w, h).toBuffer(), left: c * w, top: r * h });
  await sharp({ create: { width: w * L.length, height: h * V.length, channels: 3, background: '#000' } }).composite(comp).png().toFile(out);
})();
