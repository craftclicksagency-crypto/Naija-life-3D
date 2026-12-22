// Plays the songs through synth.ts in Chrome's offline audio, prints measurements and writes the files the game plays.
// node tools/audio/theme/render.mjs <folder for .aac> [--wav=<folder>] [--voices] [song ids...]      (--voices: each instrument alone)
import { build } from 'esbuild'; import { chromium } from '@playwright/test'; import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const args = process.argv.slice(2), voices = args.includes('--voices'), wavs = args.find((a) => a.startsWith('--wav='))?.slice(6), [out, ...only] = args.filter((a) => !a.startsWith('--'));
if (!out) throw new Error('give the folder for the .aac files');
const page = `import { SONGS, secondsOf } from './songs.ts'; import { createThemeBus, timeOf } from './synth.ts';
let song, LOOP_SECONDS; const THEME = () => song.notes; window.ids = () => SONGS.map((s) => s.id); window.pick = (id) => { song = SONGS.find((s) => s.id === id); LOOP_SECONDS = secondsOf(song); };
const sr = 44100, TAIL = 2;
const render = async (notes) => {
  const c = new OfflineAudioContext(2, Math.ceil((LOOP_SECONDS + TAIL) * sr), sr), lim = c.createDynamicsCompressor();
  lim.threshold.value = -9; lim.knee.value = 6; lim.ratio.value = 6; lim.attack.value = 0.004; lim.release.value = 0.12; lim.connect(c.destination);
  const bus = createThemeBus(c, lim, song); let i = 0;
  const feed = (t) => { while (i < notes.length && timeOf(notes[i].at, song) < t + 1.5) bus.play(notes[i++], 0); };
  feed(0); for (let t = 1; t < LOOP_SECONDS; t++) c.suspend(t).then(() => { feed(t); c.resume(); });
  return c.startRendering();
};
const rms = (d, a = 0, b = d.length) => { let s = 0; for (let i = a; i < b; i++) s += d[i] * d[i]; return +Math.sqrt(s / (b - a)).toFixed(4); };
const b64 = (u) => { let s = ''; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode(...u.subarray(i, i + 32768)); return btoa(s); };
window.voices = async () => { const r = {}; for (const v of new Set(THEME().map((n) => n.voice))) { const b = await render(THEME().filter((n) => n.voice === v)); const d = b.getChannelData(0); let p = 0; for (const x of d) p = Math.max(p, Math.abs(x)); r[v] = [rms(d), +p.toFixed(3)]; } return r; };
window.go = async () => {
  const buf = await render(THEME()), L = buf.getChannelData(0), R = buf.getChannelData(1), n = L.length;
  let peak = 0; for (let i = 0; i < n; i++) peak = Math.max(peak, Math.abs(L[i]), Math.abs(R[i]));
  const loud = rms(L), k = 0.135 / loud, soft = (x) => { const a = Math.abs(x); return a < 0.7 ? x : Math.sign(x) * (0.7 + 0.2 * Math.tanh((a - 0.7) / 0.2)); };
  for (let i = 0; i < n; i++) { L[i] = soft(L[i] * k); R[i] = soft(R[i] * k); } // rounds off the few highest peaks, so no song is quieter for one drum hit
  const band = async (lo, hi) => { const o = new OfflineAudioContext(1, n, sr), s = o.createBufferSource(); s.buffer = buf; let x = s; for (const [t, f] of [['highpass', lo], ['highpass', lo], ['lowpass', hi], ['lowpass', hi]]) { const q = o.createBiquadFilter(); q.type = t; q.frequency.value = f; x = x.connect(q); } x.connect(o.destination); s.start(); return rms((await o.startRendering()).getChannelData(0)); };
  const bar = (LOOP_SECONDS / song.bars) * sr, report = { song: song.id, notes: THEME().length, loopSeconds: LOOP_SECONDS, fileSeconds: n / sr, peakBeforeScaling: +peak.toFixed(3), barLevels: Array.from({ length: song.bars }, (_, b) => rms(L, Math.floor(b * bar), Math.floor((b + 1) * bar))), bands: { sub: await band(20, 90), bass: await band(90, 250), mid: await band(250, 2000), high: await band(2000, 6000), air: await band(6000, 18000) } };
  const pcm = new Int16Array(n * 2); for (let i = 0; i < n; i++) { pcm[2 * i] = L[i] * 32767; pcm[2 * i + 1] = R[i] * 32767; }
  const config = { codec: 'mp4a.40.2', sampleRate: sr, numberOfChannels: 2, bitrate: 128000, aac: { format: 'adts' } };
  const frames = [], enc = new AudioEncoder({ output: (f) => { const u = new Uint8Array(f.byteLength); f.copyTo(u); frames.push(u); }, error: (e) => { throw e; } });
  report.level = rms(L); report.encoder = (await AudioEncoder.isConfigSupported(config)).supported; enc.configure(config);
  for (let i = 0; i < n; i += 4410) { const m = Math.min(4410, n - i), d = new Float32Array(m * 2); d.set(L.subarray(i, i + m)); d.set(R.subarray(i, i + m), m); enc.encode(new AudioData({ format: 'f32-planar', sampleRate: sr, numberOfFrames: m, numberOfChannels: 2, timestamp: Math.round((i / sr) * 1e6), data: d })); }
  await enc.flush(); const aac = new Uint8Array(frames.reduce((a, f) => a + f.length, 0)); let at = 0; for (const f of frames) { aac.set(f, at); at += f.length; }
  const back = await new OfflineAudioContext(2, 1, sr).decodeAudioData(aac.slice().buffer); report.aacBytes = aac.length; report.aacSeconds = +back.duration.toFixed(3);
  const e = back.getChannelData(0), first = (d) => d.findIndex((x) => Math.abs(x) > 0.02) / sr; report.encoderDelay = +(first(e) - first(L)).toFixed(4);
  return { report, aac: b64(aac), pcm: b64(new Uint8Array(pcm.buffer)) };
};`;
const b = await build({ stdin: { contents: page, resolveDir: fileURLToPath(new URL('.', import.meta.url)), loader: 'js' }, bundle: true, write: false, format: 'iife' });
const browser = await chromium.launch({ channel: process.env.PW_CHANNEL ?? 'chrome' }), p = await browser.newPage();
await p.route('http://localhost/**', (r) => r.fulfill({ contentType: 'text/html', body: '<p>' })); await p.goto('http://localhost/'); // AudioEncoder needs a secure page
await p.addScriptTag({ content: b.outputFiles[0].text });
const wav = (file, pcm) => { const d = Buffer.from(pcm, 'base64'), h = Buffer.alloc(44); h.write('RIFF', 0); h.writeUInt32LE(36 + d.length, 4); h.write('WAVEfmt ', 8); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(2, 22); h.writeUInt32LE(44100, 24); h.writeUInt32LE(176400, 28); h.writeUInt16LE(4, 32); h.writeUInt16LE(16, 34); h.write('data', 36); h.writeUInt32LE(d.length, 40); fs.writeFileSync(file, Buffer.concat([h, d])); };
for (const id of (await p.evaluate(() => window.ids())).filter((i) => !only.length || only.includes(i))) {
  await p.evaluate((i) => window.pick(i), id);
  if (voices) console.log(id, JSON.stringify(await p.evaluate(() => window.voices())));
  const r = await p.evaluate(() => window.go()), name = id.replace('seed_', '').replaceAll('_', '-'); console.log(JSON.stringify(r.report));
  fs.writeFileSync(path.join(out, name + '.aac'), Buffer.from(r.aac, 'base64')); if (wavs) wav(path.join(wavs, name + '.wav'), r.pcm);
}
await browser.close();
