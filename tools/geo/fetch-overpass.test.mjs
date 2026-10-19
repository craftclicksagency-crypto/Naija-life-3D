/**
 * Tests for the downloader against a LOCAL mock Overpass server (no internet, no real OSM data).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { benchmarkQuery, fetchOverpass, windowArgs, windowBbox } from './fetch-overpass.mjs';
import { makeProjection } from './projection.mjs';

function mock(handler) {
  return new Promise((resolve) => {
    const received = [];
    const server = http.createServer((req, res) => {
      let body = '';
      req.on('data', (c) => (body += c));
      req.on('end', () => {
        received.push({ method: req.method, type: req.headers['content-type'], ua: req.headers['user-agent'], data: new URLSearchParams(body).get('data') });
        handler(received.length, res);
      });
    });
    server.listen(0, '127.0.0.1', () => resolve({ url: `http://127.0.0.1:${server.address().port}/api/interpreter`, received, close: () => server.close() }));
  });
}
const quiet = { log: () => {}, sleep: async () => {} };
const GOOD = JSON.stringify({ version: 0.6, elements: [{ type: 'way', id: 1 }, { type: 'way', id: 2 }] });
const send = (res, status, body) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(body); };

test('saves the reply with a checksum and records the exact query sent as a form post', async () => {
  const m = await mock((n, res) => send(res, 200, GOOD));
  const out = mkdtempSync(`${tmpdir()}/geo-`);
  const meta = await fetchOverpass({ name: 't1', query: 'Q1', endpoints: [m.url], outDir: out, ...quiet });
  m.close();
  assert.equal(m.received[0].method, 'POST');
  assert.match(m.received[0].type, /x-www-form-urlencoded/);
  assert.equal(m.received[0].data, 'Q1');
  assert.match(m.received[0].ua, /NaijaLife3D/);
  assert.equal(readFileSync(`${out}/t1.json`, 'utf8'), GOOD);
  assert.equal(meta.sha256, createHash('sha256').update(GOOD).digest('hex').toUpperCase());
  assert.equal(meta.elements, 2);
  assert.equal(JSON.parse(readFileSync(`${out}/t1.meta.json`, 'utf8')).licence, 'ODbL 1.0');
});

test('retries after a 429, then falls over to the next server after repeated 500s', async () => {
  const busy = await mock((n, res) => (n === 1 ? send(res, 429, 'busy') : send(res, 200, GOOD)));
  const out1 = mkdtempSync(`${tmpdir()}/geo-`);
  await fetchOverpass({ name: 'a', query: 'Q', endpoints: [busy.url], outDir: out1, ...quiet });
  assert.equal(busy.received.length, 2, 'retried once on the same server');
  busy.close();

  const broken = await mock((n, res) => send(res, 500, 'boom'));
  const good = await mock((n, res) => send(res, 200, GOOD));
  const out2 = mkdtempSync(`${tmpdir()}/geo-`);
  const meta = await fetchOverpass({ name: 'b', query: 'Q', endpoints: [broken.url, good.url], outDir: out2, ...quiet });
  assert.equal(meta.endpoint, good.url);
  assert.equal(broken.received.length, 2);
  broken.close(); good.close();
});

test('rejects HTML pages and server runtime errors instead of saving them as data', async () => {
  const html = await mock((n, res) => send(res, 200, '<html>Too many requests</html>'));
  const out = mkdtempSync(`${tmpdir()}/geo-`);
  await assert.rejects(fetchOverpass({ name: 'h', query: 'Q', endpoints: [html.url], outDir: out, ...quiet }), /not JSON/);
  assert.ok(!existsSync(`${out}/h.json`), 'nothing saved');
  html.close();

  const remark = await mock((n, res) => send(res, 200, JSON.stringify({ elements: [], remark: 'runtime error: Query timed out' })));
  await assert.rejects(fetchOverpass({ name: 'r', query: 'Q', endpoints: [remark.url], outDir: out, ...quiet }), /timed out/);
  remark.close();
});

test('a connection failure is reported with the endpoint and the underlying reason', async () => {
  const out = mkdtempSync(`${tmpdir()}/geo-`);
  const m = await mock((n, res) => send(res, 200, GOOD));
  const dead = m.url; // a port that was listening a moment ago and now refuses connections
  m.close();
  await new Promise((r) => setTimeout(r, 50));
  const port = new URL(dead).port;
  await assert.rejects(fetchOverpass({ name: 'c', query: 'Q', endpoints: [dead], outDir: out, timeoutMs: 3000, ...quiet }), new RegExp(`127\\.0\\.0\\.1:${port}.*ECONNREFUSED`, 's'));
});

test('benchmark window: bbox is centred, +-150 m, with dots as decimal separators', () => {
  const b = windowBbox(9.08, 7.47, 150);
  const [s, w, n, e] = b.slice(1, -1).split(',').map(Number);
  assert.ok(Math.abs((s + n) / 2 - 9.08) < 1e-5 && Math.abs((w + e) / 2 - 7.47) < 1e-5);
  // The box must contain the builder's whole +-150 m square and overshoot it by almost nothing (checked in the same projection).
  const proj = makeProjection({ lat: 9.08, lon: 7.47 });
  const sw = proj.forward(s, w), ne = proj.forward(n, e);
  assert.ok(sw.x <= -150 && sw.y <= -150 && ne.x >= 150 && ne.y >= 150, 'contains the window');
  assert.ok(-sw.x < 150.05 && -sw.y < 150.05 && ne.x < 150.05 && ne.y < 150.05, 'overshoots by under 5 cm');
  const q = benchmarkQuery(9.08, 7.47, 150);
  assert.ok(q.includes(b) && q.includes('way["highway"]') && q.includes('way["building"]') && q.endsWith('out body geom;'));
});

test('an empty reply does not overwrite an earlier good download (benchmark) but is accepted for discovery', async () => {
  const out = mkdtempSync(`${tmpdir()}/fo-`);
  const good = await mock((n, res) => send(res, 200, GOOD));
  await fetchOverpass({ name: 'keep', query: 'Q', endpoints: [good.url], outDir: out, ...quiet });
  const empty = await mock((n, res) => send(res, 200, JSON.stringify({ elements: [] })));
  await assert.rejects(fetchOverpass({ name: 'keep', query: 'Q', endpoints: [empty.url], outDir: out, ...quiet }), /no elements.*previous keep\.json/s);
  assert.equal(readFileSync(`${out}/keep.json`, 'utf8'), GOOD, 'the good file is untouched');
  const meta = await fetchOverpass({ name: 'rel', query: 'Q', endpoints: [empty.url], outDir: out, allowEmpty: true, ...quiet });
  assert.equal(meta.elements, 0);
  good.close(); empty.close();
});

test('an HTTP error page is reduced to its visible text so the reason can be read', async () => {
  const out = mkdtempSync(`${tmpdir()}/fo-`);
  const bad = await mock((n, res) => send(res, 400, '<html><head><style>x{}</style></head><body><h1>Error</h1><p>Error: line 1: parse error: Unknown type "wy"</p></body></html>'));
  await assert.rejects(fetchOverpass({ name: 'q', query: 'Q', endpoints: [bad.url], outDir: out, ...quiet }), /HTTP 400: Error Error: line 1: parse error: Unknown type "wy"/);
  bad.close();
});

test('window arguments are validated', () => {
  assert.deepEqual(windowArgs({ lat: '9.08', lon: '7.47' }), { lat: 9.08, lon: 7.47, half: 150 });
  assert.throws(() => windowArgs({ lat: '9.08' }), /needs --lat and --lon/);
  assert.throws(() => windowArgs({ lat: 'north', lon: '7.47' }), /needs --lat and --lon/);
  assert.throws(() => windowArgs({ lat: '99', lon: '7.47' }), /out of range/);
  assert.throws(() => windowArgs({ lat: '9', lon: '7', half: '0' }), /--half must be between/);
  assert.throws(() => windowArgs({ lat: '9', lon: '7', half: '5000' }), /--half must be between/);
});

test('discovery refuses an empty reply when a good download already exists, but accepts the first empty one', async () => {
  const out = mkdtempSync(`${tmpdir()}/fo-`);
  const empty = await mock((n, res) => send(res, 200, JSON.stringify({ elements: [] })));
  const first = await fetchOverpass({ name: 'rel', query: 'Q', endpoints: [empty.url], outDir: out, allowEmpty: true, ...quiet });
  assert.equal(first.elements, 0, 'nothing to protect yet');
  const good = await mock((n, res) => send(res, 200, GOOD));
  await fetchOverpass({ name: 'rel', query: 'Q', endpoints: [good.url], outDir: out, ...quiet });
  await assert.rejects(fetchOverpass({ name: 'rel', query: 'Q', endpoints: [empty.url], outDir: out, allowEmpty: true, ...quiet }), /previous rel\.json \(2 elements\) was kept/);
  assert.equal(readFileSync(`${out}/rel.json`, 'utf8'), GOOD);
  empty.close(); good.close();
});

test('a save failure does not re-send the query to the next mirror and leaves no .tmp file', async () => {
  const a = await mock((n, res) => send(res, 200, GOOD));
  const b = await mock((n, res) => send(res, 200, GOOD));
  const out = mkdtempSync(`${tmpdir()}/fo-`);
  // A directory where the final file should go makes the rename fail on every platform.
  mkdirSync(`${out}/blocked.json`);
  await assert.rejects(fetchOverpass({ name: 'blocked', query: 'Q', endpoints: [a.url, b.url], outDir: out, ...quiet }), /could not be saved/);
  assert.equal(a.received.length, 1);
  assert.equal(b.received.length, 0, 'the second mirror was never asked');
  assert.ok(!existsSync(`${out}/blocked.json.tmp`));
  a.close(); b.close();
});

test('window numbers must be plain decimals: blank, hex and text are refused', () => {
  for (const bad of ['', ' ', '0x10', '9,08', 'north']) assert.throws(() => windowArgs({ lat: bad, lon: '7.47' }), /plain decimal numbers/);
  assert.deepEqual(windowArgs({ lat: '-9.5', lon: '7.47', half: '200' }), { lat: -9.5, lon: 7.47, half: 200 });
});
