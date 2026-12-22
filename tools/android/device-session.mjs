/**
 * Plays a scripted session of the device test build on a phone connected by USB, and fetches the report.
 *   node tools/android/device-session.mjs --profile low|full|auto --minutes 5 --out .local/evidence/phase01/s7
 *
 * --start <file>: the first run stores the game's saved data there; later runs put it back, so they start from the same place.
 * --cross: walks straight on from the start save (one in Abuja Estate facing the gate) into Wuse II, then stands still.
 * --cpu: also keeps a CPU profile of the crossing (it slows the game a little: take the frame times from a run without it).
 *
 * Movement uses real touches (adb shell input), so they pass through Android's own touch handling. Menus are pressed
 * through the page. Frame times, freezes and touch delay come from the recorder inside the game (src/perf/DeviceRecorder.tsx);
 * memory of the page's own process, which the app may not read, comes from dumpsys here.
 */
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i < 0 ? d : process.argv[i + 1]; };
const PROFILE = arg('profile', 'auto'), MINUTES = Number(arg('minutes', 5)), OUT = arg('out', '.local/evidence/phase01/s7'), PLACE = arg('place', 'abuja-estate');
const CROSS = process.argv.includes('--cross'), CPU = process.argv.includes('--cpu');
const APP = 'com.craftclicks.naijalife3d', PORT = 9333;
const ADB = path.join(process.env.LOCALAPPDATA, 'Android/Sdk/platform-tools/adb.exe');
const run = (...a) => execFileSync(ADB, a, { encoding: 'utf8', maxBuffer: 64e6, env: { ...process.env, MSYS_NO_PATHCONV: '1' } }).replaceAll('\r', '');
let drops = 0; // a loose cable: the game plays on, so wait for the phone (3 minutes at most) and go on
const adb = (...a) => {
  try { return run(...a); } catch (e) {
    if (!/no devices|device offline|not found|device '.*'/.test(String(e.stderr ?? e.message))) throw e;
    drops++; console.log(new Date().toTimeString().slice(0, 8), 'USB connection lost, waiting');
    execFileSync(ADB, ['wait-for-device'], { timeout: 180000 }); return run(...a);
  }
};
const sh = (c) => adb('shell', c);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (...a) => console.log(new Date().toTimeString().slice(0, 8), ...a);
fs.mkdirSync(OUT, { recursive: true });

let ws, id = 0; const waiting = new Map();
async function connect() {
  for (let i = 0; i < 60; i++) {
    try {
      const pid = sh(`pidof ${APP} || true`).trim().split(/\s+/)[0];
      if (pid) {
        adb('forward', `tcp:${PORT}`, `localabstract:webview_devtools_remote_${pid}`);
        const page = (await (await fetch(`http://127.0.0.1:${PORT}/json`)).json()).find((p) => p.type === 'page' && p.url.includes('localhost'));
        if (page) {
          ws?.close(); ws = new WebSocket(page.webSocketDebuggerUrl);
          await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = () => no(new Error('debugger')); });
          ws.onmessage = (m) => { const d = JSON.parse(m.data); waiting.get(d.id)?.(d); waiting.delete(d.id); };
          return;
        }
      }
    } catch { /* not up yet */ }
    await sleep(1000);
  }
  throw new Error('the game did not open');
}
const js = (expression, timeout = 60000) => new Promise((ok, no) => {
  const n = ++id, t = setTimeout(() => { waiting.delete(n); no(new Error('no answer from the page: ' + expression.slice(0, 60))); }, timeout);
  waiting.set(n, (d) => { clearTimeout(t); if (d.result?.exceptionDetails) no(new Error(d.result.exceptionDetails.exception?.description ?? 'page error')); else ok(d.result?.result?.value); });
  ws.send(JSON.stringify({ id: n, method: 'Runtime.evaluate', params: { expression, awaitPromise: true, returnByValue: true } }));
});
const cdp = (method, params = {}, timeout = 180000) => new Promise((ok, no) => {
  const n = ++id, t = setTimeout(() => { waiting.delete(n); no(new Error('no answer to ' + method)); }, timeout);
  waiting.set(n, (d) => { clearTimeout(t); if (d.error) no(new Error(d.error.message)); else ok(d.result); });
  ws.send(JSON.stringify({ id: n, method, params }));
});
async function until(what, expression, ms) {
  const end = Date.now() + ms;
  while (Date.now() < end) { if (await js(`!!(${expression})`).catch(() => false)) return; await sleep(500); }
  shot('stuck'); throw new Error('timed out waiting for: ' + what);
}
const BUTTON = (re) => `[...document.querySelectorAll('button')].find((b) => ${re}.test((b.getAttribute('aria-label') || b.textContent).trim()) && !b.disabled && b.getClientRects().length)`;
async function press(re, ms = 60000) { await until('button ' + re, BUTTON(re), ms); await js(`${BUTTON(re)}.click()`); await sleep(700); }
const shot = (name) => fs.writeFileSync(path.join(OUT, `${PROFILE}-${name}.png`), execFileSync(ADB, ['exec-out', 'screencap', '-p'], { maxBuffer: 64e6 }));

/** Page pixels to screen pixels, measured with one real tap. */
let scale = { k: 1, dx: 0, dy: 0 };
async function calibrate() {
  const k = await js('devicePixelRatio');
  await js(`window.__cal = null; addEventListener('touchstart', (e) => { window.__cal = [e.touches[0].clientX, e.touches[0].clientY]; }, { capture: true, once: true }); 1`);
  const [w, h] = sh('wm size').trim().split('\n').pop().split(' ').pop().split('x').map(Number);
  const land = await js('innerWidth > innerHeight'), X = Math.round((land ? Math.max(w, h) : Math.min(w, h)) * 0.6), Y = Math.round((land ? Math.min(w, h) : Math.max(w, h)) * 0.45);
  sh(`input tap ${X} ${Y}`); await until('a real tap to arrive', 'window.__cal', 15000);
  const [cx, cy] = await js('window.__cal'); scale = { k, dx: X - cx * k, dy: Y - cy * k };
}
const toScreen = (x, y) => [Math.round(x * scale.k + scale.dx), Math.round(y * scale.k + scale.dy)];
async function stick(dx, dy, ms) {
  const r = await js(`(() => { const r = document.querySelector('[data-testid=joystick]')?.getBoundingClientRect(); return r && [r.left + r.width / 2, r.top + r.height / 2]; })()`);
  if (!r) return false;
  const [x0, y0] = toScreen(r[0], r[1]), [x1, y1] = toScreen(r[0] + dx * 44, r[1] + dy * 44);
  sh(`input swipe ${x0} ${y0} ${x1} ${y1} ${ms}`); return true;
}
async function look(dx, ms = 400) {
  const r = await js(`(() => { const r = document.querySelector('[data-testid=camera-zone]').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height * 0.4]; })()`);
  const [x0, y0] = toScreen(r[0], r[1]), [x1, y1] = toScreen(r[0] + dx, r[1]); sh(`input swipe ${x0} ${y0} ${x1} ${y1} ${ms}`);
}
// Real fingers show up in getevent; touches sent by this script do not. Any real touch means the run was not clean.
let fingers = 0; const fingerTimes = [];
const watcher = spawn(ADB, ['shell', 'getevent', '-l']); watcher.stdout.on('data', (d) => { const n = (String(d).match(/ABS_MT_TRACKING_ID/g) ?? []).length; if (n) { fingers += n; if (fingerTimes.length < 200) fingerTimes.push(new Date().toTimeString().slice(0, 8)); } });
const memory = [];
function sampleMemory() {
  const total = (p) => { try { const m = /TOTAL\s+(\d+)/.exec(sh(`dumpsys meminfo ${p}`)); return m ? Math.round(m[1] / 1024) : null; } catch { return null; } };
  const page = sh('ps -A -o PID,NAME,RSS').split('\n').filter((l) => /sandboxed_process|privileged_process|webview/i.test(l)).map((l) => l.trim().split(/\s+/)).sort((a, b) => b[2] - a[2])[0];
  memory.push({ time: new Date().toISOString(), appMB: total(APP), pageProcess: page?.[1] ?? null, pageMB: page ? total(page[0]) : null, freeMB: Math.round(/MemAvailable:\s+(\d+)/.exec(sh('cat /proc/meminfo'))[1] / 1024) });
  log('memory', JSON.stringify(memory.at(-1)));
}

try {
  sh('input keyevent KEYCODE_WAKEUP'); adb('logcat', '-c');
  sh(`am force-stop ${APP}`); sh(`monkey -p ${APP} -c android.intent.category.LAUNCHER 1 >/dev/null 2>&1`);
  await connect(); await until('the page storage', 'localStorage.length >= 0 && document.readyState !== "loading"', 60000); log('page open');
  await js(`(() => { const k = 'naija-life-3d.device-profile'; ${PROFILE === 'auto' ? 'localStorage.removeItem(k)' : `localStorage.setItem(k, '${PROFILE}')`}; return 1; })()`);
  const START = arg('start');
  // what the phone held before this run, in case it is wanted back
  fs.writeFileSync(path.join(OUT, `phone-save-${new Date().toISOString().replace(/[:.]/g, '-')}.json`), await js(`JSON.stringify(Object.fromEntries(Object.entries(localStorage).filter(([k]) => k.startsWith('naija-life-3d.'))))`));
  if (START && fs.existsSync(START)) await js(`(() => { const d = ${fs.readFileSync(START, 'utf8')}; for (const [k, v] of Object.entries(d)) localStorage.setItem(k, v); return 1; })()`);
  else if (START) fs.writeFileSync(START, await js(`JSON.stringify(Object.fromEntries(Object.entries(localStorage).filter(([k]) => k.startsWith('naija-life-3d.') && k !== 'naija-life-3d.device-profile')))`));
  await sleep(10000); // the browser writes storage to the phone some seconds later; closing at once lost the setting
  // start again, so the whole load runs with the chosen graphics
  sh(`am force-stop ${APP}`); await sleep(1500); const t0 = Date.now(); sh(`monkey -p ${APP} -c android.intent.category.LAUNCHER 1 >/dev/null 2>&1`);
  await connect();
  const title = `${BUTTON('/^(Play|New game|Continue)$/')}`, age = `[...document.querySelectorAll('h1,h2,h3')].some((h) => h.textContent.includes('How old are you'))`;
  await until('title or age question', `${title} || ${age}`, 300000);
  if (await js(age)) {
    await js(`(() => { const i = document.querySelector('input'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(i, '30'); i.dispatchEvent(new Event('input', { bubbles: true })); return 1; })()`);
    await press('/^Continue$/');
  }
  await until('title', title, 300000); 
  const isLow = await js(`document.documentElement.classList.contains('low-end')`); log('graphics in use:', isLow ? 'low' : 'full');
  if (PROFILE !== 'auto' && isLow !== (PROFILE === 'low')) throw new Error('the game is not using the graphics asked for');
  log('title after', ((Date.now() - t0) / 1000).toFixed(1), 's'); shot('title');
  if (await js(`!!${BUTTON('/^Continue$/')}`)) await press('/^Continue$/');
  else { await press('/^(Play|New game)$/'); await sleep(3000); shot('creator'); for (let i = 0; i < 3; i++) await press('/^Next$/'); await press('/Continue to Enter World/'); }
  await sleep(1500);
  if (await js(`!!document.querySelector('[data-location="${PLACE}"]')`)) await js(`document.querySelector('[data-location="${PLACE}"]').click()`);
  const t1 = Date.now(); // Continue goes straight into the world; a new game asks for the place first
  await until('the world or its entry screen', `document.querySelector('[data-testid=joystick]') || ${BUTTON('/Enter World/')}`, 300000);
  if (!await js(`!!document.querySelector('[data-testid=joystick]')`)) await press('/Enter World/');
  await until('the world', `document.querySelector('[data-testid=joystick]')`, 300000); log('world after', ((Date.now() - t1) / 1000).toFixed(1), 's');
  await js('window.__run = 1'); await sleep(5000); await calibrate(); shot('world'); sampleMemory();
  if (CROSS) {
    const place = () => js(`(() => { const k = Object.keys(localStorage).find((k) => k.startsWith('naija-life-3d.save.')); const d = JSON.parse(localStorage.getItem(k)); return { location: d.location, ...d.player }; })()`, 60000);
    log('start', JSON.stringify(await place()));
    if (CPU) { await cdp('Profiler.enable'); await cdp('Profiler.setSamplingInterval', { interval: 1000 }); await cdp('Profiler.start'); }
    const went = Date.now(); let p;
    do { await stick(0, -2.5, 6000); p = await place(); log(JSON.stringify(p)); } while (p.location !== 'wuse-2' && Date.now() - went < 240000);
    if (p.location !== 'wuse-2') throw new Error('did not reach Wuse II');
    log('in Wuse II (last save)'); await stick(0, -2.5, 6000); await sleep(40000);
    if (CPU) { const { profile } = await cdp('Profiler.stop'); fs.writeFileSync(path.join(OUT, `${PROFILE}-cross.cpuprofile`), JSON.stringify(profile)); log('CPU profile kept'); }
    shot('crossed'); await sleep(6000);
  }
  // --snapshot 5: also keeps the report as it stood after 5 minutes, to compare a long run with short ones
  const SNAP = Number(arg('snapshot', 0)), from = Date.now(); let snapped = !SNAP;
  const end = from + MINUTES * 60000; let n = 0, lastMem = Date.now();
  while (!CROSS && Date.now() < end) {
    if (!sh(`pidof ${APP} || true`).trim()) throw new Error('THE GAME CLOSED after ' + Math.round((Date.now() - t0) / 1000) + ' s');
    let same = await js('window.__run === 1', 15000).catch(() => null);
    if (same === null) { await connect(); same = await js('window.__run === 1', 15000).catch(() => false); }
    if (!same) throw new Error('the game was restarted during the run');
    const step = n++ % 6;
    if (step === 4) await look(n % 12 < 6 ? 160 : -160); else if (step === 5) await sleep(4000); else await stick(0, step % 2 ? 0.95 : -0.95, 5000);
    if (!snapped && Date.now() - from > SNAP * 60000) {
      snapped = true; const dir = `/sdcard/Android/data/${APP}/files/perf`; adb('pull', `${dir}/${sh(`ls -t ${dir} | grep 'json$' | head -1`).trim()}`, path.join(OUT, 'snapshot.json')); log('snapshot taken');
    }
    if (Date.now() - lastMem > 60000) { lastMem = Date.now(); sampleMemory(); }
  }
  await sleep(6000); log('finished', MINUTES, 'minutes');
} catch (e) { log('STOPPED:', e.message); process.exitCode = 1; try { shot('stopped'); } catch { /* phone gone */ } }
finally {
  const dir = `/sdcard/Android/data/${APP}/files/perf`;
  const last = sh(`ls -t ${dir} 2>/dev/null | head -1`).trim();
  if (last) { adb('pull', `${dir}/${last}`, path.join(OUT, last)); log('report', path.join(OUT, last)); }
  fs.writeFileSync(path.join(OUT, `${PROFILE}-memory.json`), JSON.stringify(memory, null, 1));
  fs.writeFileSync(path.join(OUT, `${PROFILE}-logcat.txt`), sh('logcat -d -v time *:W | grep -iE "naija|chromium|capacitor|lowmemory|am_kill|am_proc_died|Fatal|ANR|adreno|OutOfMemory" | tail -400 || true'));
  ws?.close(); watcher.kill(); log('USB drops:', drops); log('real finger touches during the run:', fingers, fingerTimes.slice(0, 10).join(' '));
}
