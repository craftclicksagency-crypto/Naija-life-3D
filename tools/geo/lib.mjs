/**
 * Shared helpers for the geographic data pipeline (tools/geo).
 *
 * Every script records what it downloaded in data/geo/manifest.json: source URL, licence,
 * retrieval time, file checksum and confidence. Raw downloads go to data/geo/raw (git-ignored);
 * processed outputs that the game or reports use are small and committed.
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import dns from 'node:dns';

// Some networks time out on IPv6 to cloud storage; prefer IPv4.
dns.setDefaultResultOrder('ipv4first');

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
export const RAW = path.join(ROOT, 'data/geo/raw');
export const MANIFEST = path.join(ROOT, 'data/geo/manifest.json');
fs.mkdirSync(RAW, { recursive: true });

/** The approved benchmark: Aminu Kano Crescent around Alexandria Crescent and Monrovia Street. */
export const BENCHMARK = {
  id: 'wuse2-akc-banex',
  name: 'Aminu Kano Crescent at Alexandria Crescent / Monrovia Street (Wuse II)',
  centre: { lat: 9.0838, lon: 7.469 },
  /** Half-size of the square data window, metres (covers the 250–300 m segment plus context). */
  halfSize: 300,
};

/** Degrees bounding box (south, west, north, east) of a metre half-size square around a point. */
export function bboxAround({ lat, lon }, half) {
  const dLat = half / 110574;
  const dLon = half / (111320 * Math.cos((lat * Math.PI) / 180));
  return { south: lat - dLat, west: lon - dLon, north: lat + dLat, east: lon + dLon };
}

const UA = { 'User-Agent': 'naija-life-geo-pipeline/1.0 (research; contact via repository owner)' };

/** fetch with retries and a timeout; returns a Buffer. */
export async function download(url, { headers = {}, tries = 4, timeoutMs = 120_000 } = {}) {
  let last;
  for (let i = 0; i < tries; i++) {
    try {
      const r = await fetch(url, { headers: { ...UA, ...headers }, signal: AbortSignal.timeout(timeoutMs) });
      if (!r.ok) throw new Error(`${r.status} ${r.statusText} for ${url}`);
      return Buffer.from(await r.arrayBuffer());
    } catch (e) {
      last = e;
      await new Promise((res) => setTimeout(res, 2000 * (i + 1)));
    }
  }
  throw last;
}

export const sha256 = (buf) => crypto.createHash('sha256').update(buf).digest('hex');

/** Adds or replaces one dataset entry in data/geo/manifest.json. */
export function record(entry) {
  const m = fs.existsSync(MANIFEST) ? JSON.parse(fs.readFileSync(MANIFEST, 'utf8')) : { note: 'Datasets used by the geographic pipeline. Written by tools/geo; see docs/geo/data-register.md.', datasets: {} };
  m.datasets[entry.id] = entry;
  fs.mkdirSync(path.dirname(MANIFEST), { recursive: true });
  fs.writeFileSync(MANIFEST, JSON.stringify(m, null, 2) + '\n');
}

export const rel = (p) => path.relative(ROOT, p).replaceAll('\\', '/');
