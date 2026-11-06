/**
 * A minimal streaming reader for OpenStreetMap extracts (.osm.pbf): zlib blobs of protobuf
 * PrimitiveBlocks, no dependencies. Shared by extract-places-pbf.mjs and audit-districts.mjs.
 */
import fs from 'node:fs';
import zlib from 'node:zlib';

// ---- minimal protobuf reading (varints are < 2^53 in OSM data, so plain numbers are exact)
let buf, pos;
function varint() {
  let x = 0, s = 1, c;
  do { c = buf[pos++]; x += (c & 127) * s; s *= 128; } while (c & 128);
  return x;
}
const zz = (v) => (v % 2 === 1 ? -(v + 1) / 2 : v / 2);
/** Calls fn(field, wireType, end) for each field of the message in buf[start, end); fn must consume length-delimited values (or return to skip). */
function fields(start, end, fn) {
  pos = start;
  while (pos < end) {
    const key = varint(), f = Math.floor(key / 8), w = key & 7;
    if (w === 0) { const v = varint(); fn(f, w, v); }
    else if (w === 2) { const len = varint(), s = pos; fn(f, w, s, s + len); pos = s + len; }
    else if (w === 5) { pos += 4; }
    else if (w === 1) { pos += 8; }
    else throw new Error(`wire type ${w}`);
  }
}
function packed(s, e, signedDelta) {
  const out = [];
  const save = pos;
  pos = s;
  let acc = 0;
  while (pos < e) { const v = varint(); if (signedDelta) { acc += zz(v); out.push(acc); } else out.push(v); }
  pos = save;
  return out;
}

/** Reads the extract blob by blob; calls onBlock(block) for each OSMData block. */
export function readBlocks(file, onBlock, wanted, opts = {}) {
  const fd = fs.openSync(file, 'r');
  const size = fs.fstatSync(fd).size;
  const head = Buffer.alloc(4);
  let off = 0, n = 0, header = null;
  const t0 = Date.now();
  try {
    while (off < size) {
      fs.readSync(fd, head, 0, 4, off); off += 4;
      const hl = head.readUInt32BE(0);
      const hb = Buffer.alloc(hl); fs.readSync(fd, hb, 0, hl, off); off += hl;
      let type = '', dataSize = 0;
      buf = hb;
      fields(0, hl, (f, w, a, b) => { if (f === 1) type = hb.toString('utf8', a, b); else if (f === 3) dataSize = a; });
      if (off + dataSize > size) { if (opts.allowTruncated) break; throw new Error('truncated extract: re-download it'); }
      const blob = Buffer.alloc(dataSize); fs.readSync(fd, blob, 0, dataSize, off); off += dataSize;
      let data = null;
      buf = blob;
      fields(0, dataSize, (f, w, a, b) => { if (f === 1) data = blob.subarray(a, b); else if (f === 3) data = zlib.inflateSync(blob.subarray(a, b)); });
      if (!data) throw new Error('unsupported blob compression');
      if (type === 'OSMHeader') header = parseHeader(data);
      else if (type === 'OSMData') parseBlock(data, wanted, onBlock, !!opts.allTags);
      if (++n % 2000 === 0) process.stdout.write(`  ${(off / 1e6).toFixed(0)} / ${(size / 1e6).toFixed(0)} MB, ${((Date.now() - t0) / 1000).toFixed(0)} s\r`);
    }
  } finally { fs.closeSync(fd); }
  process.stdout.write('\n');
  return header;
}
function parseHeader(data) {
  buf = data;
  const h = { features: [] };
  fields(0, data.length, (f, w, a, b) => {
    if (f === 4) h.features.push(data.toString('utf8', a, b));
    if (f === 32) h.timestamp = new Date(a * 1000).toISOString(); // osmosis_replication_timestamp
    if (f === 16) h.writingProgram = data.toString('utf8', a, b);
  });
  return h;
}

/** wanted: { nodes, ways, relations } booleans; tags are decoded for named elements only, or for every tagged element with allTags; onBlock receives { strings, gran, latOff, lonOff, nodes(cb), ways(cb), relations(cb) }. */
function parseBlock(data, wanted, onBlock, allTags) {
  buf = data;
  const strRanges = [], groups = [];
  let gran = 100, latOff = 0, lonOff = 0;
  fields(0, data.length, (f, w, a, b) => {
    if (f === 1) { const save = pos; fields(a, b, (g, w2, s, e) => { if (g === 1) strRanges.push([s, e]); }); pos = save; }
    else if (f === 2) groups.push([a, b]);
    else if (f === 17) gran = a;
    else if (f === 19) latOff = a;
    else if (f === 20) lonOff = a;
  });
  const strCache = new Map();
  const str = (i) => { let s = strCache.get(i); if (s === undefined) { const [a, b] = strRanges[i]; s = data.toString('utf8', a, b); strCache.set(i, s); } return s; };
  let nameIdx = -1;
  for (let i = 0; i < strRanges.length; i++) { const [a, b] = strRanges[i]; if (b - a === 4 && data.toString('utf8', a, b) === 'name') { nameIdx = i; break; } }
  const coord = (v, off) => (off + gran * v) * 1e-9;
  for (const [ga, gb] of groups) {
    buf = data;
    fields(ga, gb, (f, w, a, b) => {
      const save = pos;
      if (f === 2 && wanted.nodes) {
        // DenseNodes
        let ids, lats, lons, kv = null;
        fields(a, b, (g, w2, s, e) => {
          if (g === 1) ids = packed(s, e, true);
          else if (g === 8) lats = packed(s, e, true);
          else if (g === 9) lons = packed(s, e, true);
          else if (g === 10) kv = packed(s, e, false);
        });
        let k = 0;
        for (let i = 0; i < ids.length; i++) {
          let tags = null;
          if (kv) {
            const start = k;
            while (kv[k] !== 0) k += 2;
            if ((allTags || nameIdx >= 0) && k > start) {
              for (let j = start; j < k; j += 2) if (allTags || kv[j] === nameIdx) { tags = {}; for (let q = start; q < k; q += 2) tags[str(kv[q])] = str(kv[q + 1]); break; }
            }
            k++;
          }
          onBlock.node(ids[i], coord(lats[i], latOff), coord(lons[i], lonOff), tags);
        }
      } else if (f === 1 && wanted.nodes) {
        let id = 0, keys = [], vals = [], lat = 0, lon = 0;
        fields(a, b, (g, w2, s, e) => {
          if (g === 1) id = zz(s); else if (g === 2) keys = packed(s, e, false); else if (g === 3) vals = packed(s, e, false);
          else if (g === 8) lat = zz(s); else if (g === 9) lon = zz(s);
        });
        const tags = (allTags ? keys.length : keys.includes(nameIdx)) ? Object.fromEntries(keys.map((x, i) => [str(x), str(vals[i])])) : null;
        onBlock.node(id, coord(lat, latOff), coord(lon, lonOff), tags);
      } else if (f === 3 && wanted.ways) {
        let id = 0, keys = [], vals = [], refsAt = null;
        fields(a, b, (g, w2, s, e) => {
          if (g === 1) id = s; else if (g === 2) keys = packed(s, e, false); else if (g === 3) vals = packed(s, e, false); else if (g === 8) refsAt = [s, e];
        });
        const named = allTags ? keys.length > 0 : keys.includes(nameIdx);
        onBlock.way(id, named ? Object.fromEntries(keys.map((x, i) => [str(x), str(vals[i])])) : null, () => (refsAt ? packed(refsAt[0], refsAt[1], true) : []));
      } else if (f === 4 && wanted.relations) {
        let id = 0, keys = [], vals = [], mem = null, types = null;
        fields(a, b, (g, w2, s, e) => {
          if (g === 1) id = s; else if (g === 2) keys = packed(s, e, false); else if (g === 3) vals = packed(s, e, false);
          else if (g === 9) mem = packed(s, e, true); else if (g === 10) types = packed(s, e, false);
        });
        if (allTags ? keys.length > 0 : keys.includes(nameIdx)) onBlock.relation(id, Object.fromEntries(keys.map((x, i) => [str(x), str(vals[i])])), (mem ?? []).map((m, i) => [types[i], m]));
      }
      pos = save;
    });
  }
}

