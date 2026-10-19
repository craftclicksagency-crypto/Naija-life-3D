#!/usr/bin/env node
/**
 * Downloads OpenStreetMap data for the Wuse II grey-box through the public Overpass API.
 * Plain Node (uses its own TLS stack, so it also works where Windows PowerShell 5.1 cannot connect).
 *
 *   node tools/geo/fetch-overpass.mjs discovery
 *   node tools/geo/fetch-overpass.mjs benchmark --lat <lat> --lon <lon> [--half 150]
 *   node tools/geo/fetch-overpass.mjs print-queries        (prints the queries, to paste into https://overpass-turbo.eu)
 *
 * Options: --out <dir> (default data/wuse2/raw)   --endpoints <url,url,...>
 *
 * Stage "discovery" asks OSM about relation 12200353, the streets named Aminu Kano Crescent, Alexandria
 * Crescent and Monrovia Street inside a generous search box around central Abuja (a search area only, not a
 * claim about where Wuse II is), and every highway that shares a node with Aminu Kano Crescent. Stage "benchmark" downloads everything inside a square
 * window around a centre taken from the discovery report. Each download is saved with a .meta.json
 * (query, server, UTC time, size, SHA-256). OSM data is (c) OpenStreetMap contributors, ODbL 1.0.
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { htmlText, isMain, isOverpassErrorRemark, parseArgs } from './cli.mjs';
import { makeProjection } from './projection.mjs';

export const DEFAULT_ENDPOINTS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
  'https://overpass.private.coffee/api/interpreter',
];
const USER_AGENT = 'NaijaLife3D-geo-pipeline/0.1 (https://github.com/craftclicksagency-crypto/Naija-life-3D)';

export const DISCOVERY_QUERIES = {
  'discovery-relation': '[out:json][timeout:60];rel(12200353);out tags bb;',
  'discovery-streets':
    '[out:json][timeout:120];way["highway"]["name"~"Aminu Kano|Alexandria|Monrovia",i](8.95,7.30,9.20,7.70);out body geom;',
  // Aminu Kano Crescent plus EVERY highway way (named or not) that shares a node with it: real topological junctions.
  'discovery-akc-junctions':
    '[out:json][timeout:120];way["highway"]["name"~"Aminu Kano Crescent",i](8.95,7.30,9.20,7.70)->.akc;node(w.akc)->.n;(.akc;way(bn.n)["highway"];);out body geom;',
};

/**
 * The Overpass bbox "(south,west,north,east)" that contains the world builder's square window of +-halfSizeMetres around
 * a centre. Corners are computed in the same local Transverse Mercator the builder uses, not from a metres-per-degree constant.
 */
export function windowBbox(lat, lon, halfSizeMetres) {
  const proj = makeProjection({ lat, lon });
  const h = halfSizeMetres;
  const corners = [[-h, -h], [h, -h], [h, h], [-h, h]].map(([x, y]) => proj.inverse(x, y));
  // Round OUTWARD to 7 decimals (about 1 cm) so rounding can never shave the window.
  const lo = (n) => (Math.floor(n * 1e7) / 1e7).toFixed(7);
  const hi = (n) => (Math.ceil(n * 1e7) / 1e7).toFixed(7);
  return `(${lo(Math.min(...corners.map((c) => c.lat)))},${lo(Math.min(...corners.map((c) => c.lon)))},${hi(Math.max(...corners.map((c) => c.lat)))},${hi(Math.max(...corners.map((c) => c.lon)))})`;
}

export function benchmarkQuery(lat, lon, halfSizeMetres) {
  const b = windowBbox(lat, lon, halfSizeMetres);
  return (
    '[out:json][timeout:180];(' +
    `way["highway"]${b};way["building"]${b};relation["building"]${b};` +
    `nwr["name"]["amenity"]${b};nwr["name"]["shop"]${b};nwr["name"]["tourism"]${b};nwr["name"]["office"]${b};` +
    ');out body geom;'
  );
}

const sleepMs = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * POSTs one query, trying each endpoint in turn (twice, with a pause, on 429/5xx). Saves <name>.json and
 * <name>.meta.json into outDir and returns the metadata.
 */
export async function fetchOverpass({ name, query, endpoints = DEFAULT_ENDPOINTS, outDir, sleep = sleepMs, timeoutMs = 200_000, log = console.log, allowEmpty = false }) {
  mkdirSync(outDir, { recursive: true });
  const problems = [];
  let reply = null;
  for (const endpoint of endpoints) {
    if (reply) break;
    for (let attempt = 1; attempt <= 2; attempt++) {
      try {
        log(`[${name}] POST ${endpoint} (attempt ${attempt})`);
        const res = await fetch(endpoint, {
          method: 'POST',
          headers: { 'content-type': 'application/x-www-form-urlencoded', 'user-agent': USER_AGENT, accept: '*/*' },
          body: new URLSearchParams({ data: query }),
          signal: AbortSignal.timeout(timeoutMs),
        });
        const text = await res.text();
        if (res.status === 429 || res.status >= 500) {
          problems.push(`${endpoint}: HTTP ${res.status}`);
          if (attempt === 1) { const wait = Math.min(Number(res.headers.get('retry-after')) || 5, 60); log(`[${name}] waiting ${wait} s before retrying`); await sleep(wait * 1000); continue; }
          break;
        }
        if (!res.ok) { problems.push(`${endpoint}: HTTP ${res.status}: ${htmlText(text)}`); break; }
        let json;
        try { json = JSON.parse(text); } catch { problems.push(`${endpoint}: reply was not JSON (${htmlText(text, 300)})`); break; }
        if (!Array.isArray(json.elements)) { problems.push(`${endpoint}: reply has no "elements"`); break; }
        if (isOverpassErrorRemark(json.remark)) {
          problems.push(`${endpoint}: server said "${json.remark}"`);
          if (attempt === 1) { await sleep(5000); continue; }
          break;
        }
        const meta = {
          name, endpoint, retrievedUtc: new Date().toISOString(), bytes: Buffer.byteLength(text),
          sha256: createHash('sha256').update(text).digest('hex').toUpperCase(),
          elements: json.elements.length, query, licence: 'ODbL 1.0', attribution: '(c) OpenStreetMap contributors',
        };
        if (json.elements.length === 0) {
          // An empty reply must never replace an earlier good download.
          const previous = readPreviousElements(`${outDir}/${name}.json`);
          if (!allowEmpty || previous > 0) {
            problems.push(`${endpoint}: the reply has no elements (nothing in OSM matched the query)${previous > 0 ? `; the previous ${name}.json (${previous} elements) was kept` : ''}`);
            break;
          }
          log(`[${name}] WARNING: the reply has no elements. The query matched nothing in OSM.`);
        }
        reply = { text, meta };
        break;
      } catch (e) {
        problems.push(`${endpoint}: ${e.cause?.code ?? e.name}: ${e.message}${e.cause?.message ? ` (${e.cause.message})` : ''}`);
        break;
      }
    }
  }
  if (!reply) throw new Error(`[${name}] every Overpass endpoint failed:\n  - ${problems.join('\n  - ')}`);
  // Saving is outside the endpoint loop: a disk problem must not re-send a heavy query to the next mirror.
  const tmp = `${outDir}/${name}.json.tmp`;
  try {
    writeFileSync(tmp, reply.text);
    renameWithRetry(tmp, `${outDir}/${name}.json`);
    writeFileSync(`${outDir}/${name}.meta.json`, JSON.stringify(reply.meta, null, 2));
  } catch (e) {
    try { unlinkSync(tmp); } catch { /* nothing to clean */ }
    throw new Error(`[${name}] the download succeeded but could not be saved in ${outDir}: ${e.message}. Is the file open in another program (editor, OneDrive, antivirus)?`);
  }
  log(`[${name}] saved ${outDir}/${name}.json (${reply.meta.bytes} bytes, ${reply.meta.elements} elements)`);
  return reply.meta;
}

/** Element count of an earlier download, 0 when there is none or it is unreadable. */
function readPreviousElements(file) {
  try { return existsSync(file) ? (JSON.parse(readFileSync(file, 'utf8').replace(/^\uFEFF/, '')).elements?.length ?? 0) : 0; } catch { return 0; }
}

/** Windows can briefly refuse a rename onto a file held open by an editor or antivirus. */
function renameWithRetry(from, to, tries = 5) {
  for (let i = 1; ; i++) {
    try { return renameSync(from, to); } catch (e) {
      if (i >= tries || !['EPERM', 'EBUSY', 'EACCES'].includes(e.code)) throw e;
      const until = Date.now() + 200 * i;
      while (Date.now() < until) { /* short synchronous pause */ }
    }
  }
}

const USAGE = 'Usage: node tools/geo/fetch-overpass.mjs discovery | benchmark --lat <lat> --lon <lon> [--half 150] | print-queries [--lat <lat> --lon <lon> [--half 150]] | write-params --lat <lat> --lon <lon> [--half 150]\n  options: --out <dir>  --endpoints <url,url,...>';

/** Validates the window arguments; returns { lat, lon, half }. */
export function windowArgs(args) {
  const decimal = (v) => (typeof v === 'string' && /^-?\d+(\.\d+)?$/.test(v.trim()) ? Number(v) : NaN);
  const lat = decimal(args.lat), lon = decimal(args.lon), half = args.half === undefined ? 150 : decimal(args.half);
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) throw new Error('needs --lat and --lon (plain decimal numbers such as 9.083089, from the discovery report)');
  if (Math.abs(lat) > 90 || Math.abs(lon) > 180) throw new Error(`--lat/--lon out of range (${lat}, ${lon})`);
  if (!(half > 0 && half <= 2000)) throw new Error(`--half must be between 0 and 2000 metres (got ${args.half})`);
  return { lat, lon, half };
}

async function main() {
  let args;
  try { args = parseArgs(process.argv.slice(2), { values: ['out', 'endpoints', 'lat', 'lon', 'half'], positional: 1 }); } catch (e) { throw new Error(`${e.message}\n${USAGE}`); }
  const stage = args._[0];
  const outDir = (args.out ?? fileURLToPath(new URL('../../data/wuse2/raw', import.meta.url))).replace(/[\\/]+$/, '');
  const endpoints = args.endpoints ? args.endpoints.split(',').map((x) => x.trim()).filter(Boolean) : DEFAULT_ENDPOINTS;
  if (!endpoints.length) throw new Error('--endpoints is empty');
  if (stage === 'print-queries') {
    for (const [n, q] of Object.entries(DISCOVERY_QUERIES)) console.log(`--- ${n}\n${q}\n`);
    if (args.lat !== undefined || args.lon !== undefined) { const w = windowArgs(args); console.log(`--- benchmark-window\n${benchmarkQuery(w.lat, w.lon, w.half)}\n`); }
    else console.log('(add --lat <lat> --lon <lon> [--half 150] to print the benchmark query too)');
    return;
  }
  if (stage === 'discovery') {
    for (const [name, query] of Object.entries(DISCOVERY_QUERIES)) await fetchOverpass({ name, query, endpoints, outDir, allowEmpty: true });
    console.log('\nNext: node tools/geo/discover.mjs');
    return;
  }
  if (stage === 'benchmark') {
    let w;
    try { w = windowArgs(args); } catch (e) { throw new Error(`benchmark ${e.message}\n${USAGE}`); }
    await fetchOverpass({ name: 'benchmark-window', query: benchmarkQuery(w.lat, w.lon, w.half), endpoints, outDir });
    writeFileSync(`${outDir}/benchmark-window.params.json`, JSON.stringify({ centerLat: w.lat, centerLon: w.lon, halfSizeMetres: w.half, bbox: windowBbox(w.lat, w.lon, w.half) }, null, 2));
    console.log('\nNext: node tools/geo/build-world.mjs');
    return;
  }
  if (stage === 'write-params') {
    // For the offline route: you saved the overpass-turbo export as benchmark-window.json yourself.
    let w;
    try { w = windowArgs(args); } catch (e) { throw new Error(`write-params ${e.message}\n${USAGE}`); }
    mkdirSync(outDir, { recursive: true });
    writeFileSync(`${outDir}/benchmark-window.params.json`, JSON.stringify({ centerLat: w.lat, centerLon: w.lon, halfSizeMetres: w.half, bbox: windowBbox(w.lat, w.lon, w.half) }, null, 2));
    console.log(`Wrote ${outDir}/benchmark-window.params.json. Save the overpass-turbo JSON export of the benchmark query as ${outDir}/benchmark-window.json (UTF-8), then: node tools/geo/build-world.mjs`);
    return;
  }
  throw new Error(USAGE);
}

if (isMain(import.meta.url)) {
  main().catch((e) => { console.error(`\n${e.message}`); process.exit(1); });
}
