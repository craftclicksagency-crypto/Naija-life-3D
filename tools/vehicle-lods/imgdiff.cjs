// mean absolute RGB difference to the near render, over pixels that differ from the background in either image
const sharp = require('sharp');
const [dir, id, ref, ...cands] = process.argv.slice(2);
(async () => {
  for (const view of ['side', 'front', 'rear', 'three_quarter', 'wheel']) {
    const load = async (l) => (await sharp(`${dir}/${id}-${view}-${l}.png`).removeAlpha().raw().toBuffer({ resolveWithObject: true })).data;
    let r; try { r = await load(ref); } catch { continue; }
    const out = [];
    for (const c of cands) {
      let d; try { d = await load(c); } catch { out.push(c + ' -'); continue; }
      let sum = 0, n = 0;
      for (let i = 0; i < r.length; i += 3) {
        const dd = Math.abs(r[i] - d[i]) + Math.abs(r[i + 1] - d[i + 1]) + Math.abs(r[i + 2] - d[i + 2]);
        if (dd > 0) { sum += dd / 3; n++; }
      }
      out.push(`${c} ${(sum / (r.length / 3)).toFixed(2)}`);
    }
    console.log(id, view.padEnd(14), out.join('  '));
  }
})();
