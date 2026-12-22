import { AsyncLocalStorage } from 'node:async_hooks';
import { promisify } from 'node:util';
import { createServer } from 'node:http';
import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync, renameSync, unlinkSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { createDatabase } from './db.mjs';
import { activeRide, activeSessionRide, cancelUnpaidRide, recordQuote, recoverRide } from './taxiRide.mjs';

const hashPassword = promisify(scrypt);

const PORT = Number(process.env.PORT ?? 8787);
const preview = process.env.NAIJA_TAXI_PREVIEW === '1';
const host = process.env.HOST ?? '127.0.0.1';
if (preview) {
  const url = new URL(process.env.DATABASE_URL);
  if (process.env.NODE_ENV !== 'development' || host !== '127.0.0.1' ||
      !['postgres:', 'postgresql:'].includes(url.protocol) || url.hostname !== '127.0.0.1' ||
      url.pathname !== '/naija_disposable' || url.searchParams.size !== 1 || url.hash ||
      !/^-c search_path=test_[0-9a-f]{32}$/.test(url.searchParams.get('options')) ||
      process.env.AUTH_DELIVERY_URL || process.env.AUTH_EMAIL_MODE)
    throw new Error('Taxi preview requires local development and a disposable PostgreSQL database');
}
if (!process.env.DATABASE_URL && (process.env.NODE_ENV !== 'development' || !process.env.NAIJA_SERVER_DATA || host !== '127.0.0.1'))
  throw new Error('PostgreSQL required. Local JSON development requires an explicit private NAIJA_SERVER_DATA path.');
const ALLOWED_ORIGINS = new Set((process.env.CORS_ORIGINS ?? 'http://localhost:5173').split(',').map((origin) => origin.trim()).filter(Boolean));
const DATA_FILE = process.env.NAIJA_SERVER_DATA && resolve(process.env.NAIJA_SERVER_DATA);
const SHOP_ITEMS = { puff_puff: ['Puff-puff (5 pcs)', 300], meat_pie: ['Meat pie', 700], suya_wrap: ['Suya wrap', 1500], jollof_pack: ['Jollof rice pack', 2000], water: ['Bottled water', 200], zobo: ['Zobo drink', 400], chapman: ['Chapman', 900] };
const RESTAURANT_ITEMS = { r_jollof_chicken: ['Jollof rice & chicken', 3500], r_pounded_yam_egusi: ['Pounded yam & egusi', 4000], r_fried_rice_turkey: ['Fried rice & turkey', 4500], r_goat_pepper_soup: ['Goat meat pepper soup', 3000], r_moi_moi: ['Moi moi', 800], r_dodo: ['Fried plantain (dodo)', 700], r_zobo: ['Zobo (large)', 500], r_water: ['Bottled water', 300] };
const OUTFITS = { m_senator_suit: ['Senator Suit', 9500], m_agbada_set: ['Agbada Set', 18000], agbada_white_gold: ['Agbada White Gold', 25000], musician_star: ['Musician Star', 22000], business_mogul: ['Business Mogul', 24000], u_tracksuit_green_m: ['Green Tracksuit', 6500], f_iro_buba: ['Iro & Buba', 12000], f_kaftan_gown: ['Kaftan Gown', 9000], woman_muslim: ['Muslim Woman', 18000], u_tracksuit_green_f: ['Green Tracksuit', 6500] };
function lookup(catalog, key) {
  return typeof key === 'string' && Object.hasOwn(catalog,key) ? catalog[key] : undefined;
}

function coolingDown(accountId, mission) {
  return Object.values(state.jobs).some(job => job.accountId === accountId &&
    job.jobId === mission.id && (job.completedAt ?? job.deliveredAt ?? 0) + mission.cooldownMs > now());
}

function validLines(lines, limit) {
  let portions = 0;
  const seen = new Set();
  for (const line of lines) {
    if (typeof line?.itemId !== 'string' || seen.has(line.itemId) ||
        !Number.isInteger(line.quantity) || line.quantity < 1 || line.quantity > 10) return false;
    seen.add(line.itemId);
    portions += line.quantity;
  }
  return portions <= limit;
}

const CAREER_MISSIONS = {
  job_parcel_01: { id: 'job_parcel_01', career: 'delivery', title: 'Parcel delivery', difficulty: 1, reward: 3500, xp: 20, reputation: 2, cooldownMs: 60_000, objectives: [{ id: 'collect', label: 'Collect the parcel', districtId: 'abuja-estate', x: 0, z: 0, radius: 4 }, { id: 'deliver', label: 'Deliver the parcel', districtId: 'abuja-estate', x: 40, z: 16, radius: 4 }] },
  job_security_patrol_01: { id: 'job_security_patrol_01', career: 'security', title: 'Estate security patrol', difficulty: 1, reward: 2500, xp: 18, reputation: 3, cooldownMs: 120_000, objectives: [{ id: 'patrol_start', label: 'Report for patrol', districtId: 'abuja-estate', x: 10, z: -12, radius: 5 }, { id: 'patrol_finish', label: 'Complete the patrol', districtId: 'abuja-estate', x: 16, z: -40, radius: 5 }] },
  job_business_delivery_01: { id: 'job_business_delivery_01', career: 'business', title: 'Business supply run', difficulty: 2, reward: 5000, xp: 35, reputation: 5, cooldownMs: 180_000, objectives: [{ id: 'pickup', label: 'Collect business supplies', districtId: 'abuja-estate', x: -7.6, z: 24, radius: 5 }, { id: 'dropoff', label: 'Deliver business supplies', districtId: 'abuja-estate', x: 16, z: -40, radius: 5 }] },
};
const OWNERSHIP_CATALOG = {
  property_starter_flat: { id: 'property_starter_flat', kind: 'property', name: 'Starter flat', price: 150_000 },
  business_kiosk_01: { id: 'business_kiosk_01', kind: 'business', name: 'Wuse provisions kiosk', price: 250_000 },
  vehicle_salon_01: { id: 'vehicle_salon_01', kind: 'vehicle', name: 'Used saloon', price: 850_000 },
};
const EMPLOYMENT_CATALOG = {
  delivery: { id: 'delivery', title: 'Courier', salary: 12_000, qualificationXp: 0 },
  security: { id: 'security', title: 'Estate security officer', salary: 15_000, qualificationXp: 20 },
  business: { id: 'business', title: 'Business operator', salary: 20_000, qualificationXp: 50 },
  government: { id: 'government', title: 'Government aide', salary: 28_000, qualificationXp: 100 },
};
const now = () => Date.now();
const id = (prefix) => `${prefix}_${randomBytes(10).toString('hex')}`;
const hash = (value) => createHash('sha256').update(value).digest('hex');

const defaultState = () => ({ accounts: {}, sessions: {}, idempotency: {}, jobs: {}, events: [], authTokens: {}, securityEvents: [], economyAlerts: [] });
function load() {
  if (!existsSync(DATA_FILE)) return defaultState();

  try {
    const loaded = JSON.parse(readFileSync(DATA_FILE, 'utf8'));

    for (const key of ['accounts', 'sessions', 'idempotency', 'jobs']) {
      if (!loaded[key] || typeof loaded[key] !== 'object' || Array.isArray(loaded[key])) {
        throw new Error(`Invalid database section: ${key}`);
      }
    }

    if (!Array.isArray(loaded.events)) {
      throw new Error('Invalid events section');
    }

    loaded.authTokens ??= {};
    loaded.securityEvents ??= [];
    loaded.economyAlerts ??= [];

    return loaded;
  } catch (error) {
    throw new Error(`Database loading failed. Existing data preserved: ${error.message}`);
  }
}

const database = createDatabase();
const localState = database ? null : load();
const requests = new AsyncLocalStorage();
const current = () => requests.getStore() ?? localState;
const state = new Proxy({}, {
  get: (_, key) => current()[key],
  set: (_, key, value) => Reflect.set(current(), key, value),
});
const starter = Number(process.env.STARTER_ALLOWANCE_NAIRA ?? (process.env.NODE_ENV === 'production' ? NaN : 25000));
if (!Number.isSafeInteger(starter) || starter < 0) throw new Error('Configure STARTER_ALLOWANCE_NAIRA');
function accountMap(field) {
  return {
    get: key => state.accounts[key][field],
    set: (key, value) => { state.accounts[key][field] = value; },
    delete: key => delete state.accounts[key][field],
  };
}
const movementState = accountMap('movement');
const transitionState = accountMap('transition');
const MOVEMENT_MAX_SPEED_MPS = 7;
const VEHICLE_MAX_SPEED_MPS = 30;
const MOVEMENT_GRACE_METERS = 1.5;
const TELEPORT_DISTANCE_METERS = 60;
const CONNECTED_DISTRICTS = new Set(['abuja-estate:wuse-2', 'wuse-2:abuja-estate']);
const metrics = { startedAt: now(), requests: 0, errors: 0, durationMs: 0, slowRequests: 0 };

async function save() {
  if (database) return; // The enclosing request transaction commits once, after dispatch.
  mkdirSync(dirname(DATA_FILE), { recursive: true });

  const temporary = `${DATA_FILE}.${process.pid}.tmp`;

  try {
    writeFileSync(
      temporary,
      JSON.stringify(localState, null, 2),
      { encoding: 'utf8', flush: true }
    );

    renameSync(temporary, DATA_FILE);
  } catch (error) {
    if (existsSync(temporary)) unlinkSync(temporary);
    throw error;
  }
}

function send(res, status, body) {
  if (res.buffered) {
    res.pending = { status, body };
    return;
  }
  const origin = res.requestOrigin;
  const headers = { 'content-type': 'application/json', 'access-control-allow-headers': 'authorization,content-type,idempotency-key', 'access-control-allow-methods': 'GET,POST,DELETE,OPTIONS', 'cache-control': 'no-store', 'vary': 'Origin' };
  if (origin && ALLOWED_ORIGINS.has(origin)) headers['access-control-allow-origin'] = origin;
  res.writeHead(status, headers);
  res.end(JSON.stringify(body));
}
function fail(res, status, error, message) { send(res, status, { ok: false, error, message }); }
const MAX_BODY_BYTES = 64 * 1024;

async function body(req) {
  if (req.parsedBody) return req.parsedBody;
  const chunks = [];
  let size = 0;

  for await (const chunk of req) {
    size += chunk.length;

    if (size > MAX_BODY_BYTES) {
      const error = new Error('Request body too large.');
      error.status = 413;
      throw error;
    }

    chunks.push(chunk);
  }

  if (!size) return {};

  try {
    const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'));

    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error('Invalid JSON object.');
    }

    return parsed;
  } catch {
    const error = new Error('Invalid JSON request.');
    error.status = 400;
    throw error;
  }
}

const SESSION_TTL_MS = 24 * 60 * 60 * 1000;

function sessionKeyFor(req) {
  const match = /^Bearer ([A-Za-z0-9_-]{43})$/i.exec(req.headers.authorization ?? '');
  return match ? hash(match[1]) : null;
}

function account(req) {
  const key = sessionKeyFor(req);
  if (!key) return null;
  const session = state.sessions[key];

  if (!session) return null;

  if (!Number.isFinite(session.createdAt)) return null;

  const age = now() - session.createdAt;

  if (age < 0 || age >= SESSION_TTL_MS) return null;

  const current = state.accounts[session.accountId] ?? null;
  return current?.deletedAt ? null : current;
}

function requireAccount(req, res) {
  const a = account(req); if (!a) { fail(res, 401, 'unauthenticated', 'Sign in is required.'); return null; } return a;
}
function canonicalJSON(value) {
  if (Array.isArray(value)) {
    return '[' + value.map(canonicalJSON).join(',') + ']';
  }

  if (value !== null && typeof value === 'object') {
    return '{' + Object.keys(value).sort().map(key =>
      JSON.stringify(key) + ':' + canonicalJSON(value[key])
    ).join(',') + '}';
  }

  return JSON.stringify(value);
}

function beginIdempotency(req, res, a, input = {}) {
  const key = req.headers['idempotency-key'];

  if (typeof key !== 'string' ||
      !/^[A-Za-z0-9_-]{1,128}$/.test(key)) {
    fail(res, 400, 'invalid_idempotency_key',
      'A valid Idempotency-Key is required.');
    return null;
  }

  const storageKey = `${a.id}:${key}`;

  const fingerprint = hash(canonicalJSON({
    method: req.method,
    path: new URL(req.url, 'http://localhost').pathname,
    payload: input
  }));

  if (Object.hasOwn(state.idempotency, storageKey)) {
    const previous = state.idempotency[storageKey];

    if (previous.version !== 2 ||
        previous.fingerprint !== fingerprint) {
      fail(res, 409, 'idempotency_conflict',
        'This transaction key has already been used.');
      return null;
    }

    send(res, 200, structuredClone(previous.response));
    return null;
  }

  return { storageKey, fingerprint };
}

function storeIdempotency(transaction, response) {
  state.idempotency[transaction.storageKey] = {
    version: 2,
    fingerprint: transaction.fingerprint,
    response: structuredClone(response),
    createdAt: now()
  };
}

function remember(req, key, value) {
  const k = `${account(req).id}:${key}`; const previous = state.idempotency[k];
  if (previous) return previous;
  state.idempotency[k] = value; return null;
}
function accountView(a) {
  return { ...a.details, id: a.id, email: a.email, displayName: a.displayName, emailVerified: Boolean(a.emailVerifiedAt), wallet: a.wallet, inventory: a.inventory, profile: a.profile ?? {}, wardrobe: a.wardrobe, home: a.home, employment: a.employment ?? null, ownership: a.ownership ?? [], progression: a.progression ?? { careerXp: 0, reputation: 0 }, jobs: Object.values(state.jobs).filter((j) => j.accountId === a.id) };
}
function distance(a, b) { return Math.hypot((a?.x ?? 0) - b.x, (a?.z ?? 0) - b.z); }
function near(a, point, radius = 2.5) { return distance(a.position, point) <= radius; }
const gate = { 'abuja-estate': {x:-1.19,z:146}, 'wuse-2': {x:-1839.641445,z:-916.186223} };
const parked = {x:11.340591,z:-12.672184};
// FleetVehicles estateSpot coordinates, rounded with the client layout.
const streetOrigins = {
  'street-estate-1':[10.54,-12.08,0.007], 'street-estate-2':[10.6,22,3.142],
  'street-estate-3':[10.97,-39.32,-0.063], 'street-estate-4':[14.36,-64.06,-0.159],
  'street-wuse-1':[-1832.57,-1122.63,2.172], 'street-wuse-2':[-1570.31,-1119.81,0.761],
  'street-wuse-3':[-1704.45,-1043.78,2.312], 'street-wuse-4':[-1819.64,-1012.4,2.281],
};
function streetOrigin(id) {
  const [x,z,yaw] = streetOrigins[id];
  return {x,z,yaw,districtId:id.startsWith('street-wuse') ? 'wuse-2' : 'abuja-estate'};
}
const seatSession = req => hash(req.headers.authorization.slice(7));

function checkpoint(a) {
  return { version:1, revision:a.revision ?? 0, savedAt:a.savedAt ?? 0,
    location:a.positionDistrict, player:{...a.position,yaw:a.yaw ?? 0},
    streetCars:a.streetCars ?? {}, seat:a.streetSeat?.seat ?? null,
    occupied:a.streetSeat?.vehicleId ?? a.vehicleOccupancy?.instanceId ?? null };
}
function touchWorld(a) {
  a.revision = (a.revision ?? 0) + 1;
  a.savedAt = now();
}
function acceptMovement(a, x, z, districtId = 'abuja-estate', vehicleId = null) {
  const timestamp = now();
  if (!['abuja-estate', 'wuse-2'].includes(districtId)) return { ok: false, error: 'invalid_district', message: 'That district is not available.' };
  if (a.vehicleOccupancy) {
    if (vehicleId !== 'p11' || districtId !== 'abuja-estate' || distance({x,z},parked)>3) {
      return {ok:false,error:'parked_vehicle',message:'Exit the parked car before moving.',
        acceptedPosition:{...a.position,districtId:a.positionDistrict}};
    }
    // Preserve the collision-checked approach point for on-foot recovery.
    return {ok:true,acceptedPosition:{...a.position,districtId:a.positionDistrict}};
  }
  if (a.streetSeat && a.streetSeat.vehicleId !== vehicleId)
    return {ok:false,error:'seat_mismatch',message:'Exit your vehicle before walking.'};
  if (a.streetSeat?.seat === 'front_passenger') {
    if (districtId !== a.positionDistrict || distance(a.position,{x,z}) > 0.1)
      return {ok:false,error:'passenger_only',message:'Passengers cannot drive.'};
    return {ok:true,acceptedPosition:{...a.position,districtId}};
  }
  if (vehicleId && !a.streetSeat) return {ok:false,error:'vehicle_not_authorized',message:'No authorized vehicle.',
    acceptedPosition:{...a.position,districtId:a.positionDistrict}};
  const previous = movementState.get(a.id) ?? { x: a.position?.x ?? 0, z: a.position?.z ?? 0, districtId: a.positionDistrict ?? districtId, timestamp, vehicleId: null };
  if (previous.districtId !== districtId) {
    if (!CONNECTED_DISTRICTS.has(`${previous.districtId}:${districtId}`)) return { ok: false, error: 'invalid_transition', message: 'That district transition is not authorized.' };
    const transition = transitionState.get(a.id);
    if (!transition || transition.to !== districtId || transition.expiresAt <= timestamp) return { ok: false, error: 'transition_required', message: 'Complete the road transition before changing districts.' };
    if (transition.from !== previous.districtId || distance({x,z},gate[districtId]) > 16 ||
        distance(previous,gate[previous.districtId]) > 16) {
      return {ok:false,error:'invalid_crossing',message:'Cross at Estate Link Road.'};
    }
    transitionState.delete(a.id);
    previous.x = x; previous.z = z; previous.districtId = districtId; previous.timestamp = timestamp;
  }
  const elapsedMs = timestamp - previous.timestamp;
  const distanceMoved = Math.hypot(x - previous.x, z - previous.z);
  const elapsedSeconds = Math.max(0.1, Math.min(elapsedMs / 1000, 10));
  const authorizedVehicle = vehicleId && a.streetSeat?.vehicleId === vehicleId && a.streetSeat.seat === 'driver';
  const maxSpeed = authorizedVehicle ? VEHICLE_MAX_SPEED_MPS : MOVEMENT_MAX_SPEED_MPS;
  // Carry borrowed driver grace as time debt across requests and workers.
  const allowedDistance = authorizedVehicle
    ? Math.max(0, maxSpeed * Math.min(elapsedMs / 1000, 10) + MOVEMENT_GRACE_METERS)
    : maxSpeed * elapsedSeconds + MOVEMENT_GRACE_METERS;
  const teleport = distanceMoved > TELEPORT_DISTANCE_METERS;
  if (teleport || distanceMoved > allowedDistance) {
    const type = teleport ? 'teleport_rejected' : 'movement_rejected';
    state.events.push({ id: id('movement'), accountId: a.id, type, timestamp, districtId, from: { x: previous.x, z: previous.z }, requested: { x, z }, distanceMoved, allowedDistance });
    securityEvent(type, null, a.id, { districtId, distanceMoved, allowedDistance });
    state.events = state.events.slice(-1000);
    return { ok: false, error: teleport ? 'teleport_detected' : 'movement_rejected', message: 'Movement could not be synchronized. Continue from your last valid position.', acceptedPosition: { x: previous.x, z: previous.z, districtId } };
  }
  const movementTime = authorizedVehicle
    ? Math.max(timestamp, previous.timestamp + Math.ceil(distanceMoved * 1000 / maxSpeed))
    : timestamp;
  movementState.set(a.id, { x, z, districtId, vehicleId: authorizedVehicle ? vehicleId : null, timestamp:movementTime });
  a.position = { x, z };
  a.positionDistrict = districtId;
  touchWorld(a);
  return { ok: true, acceptedPosition: { x, z, districtId }, suspicious: false };
}

const authRateLimits = new Map();
const AUTH_WINDOW_MS = 60_000;

async function allowAuthRequest(req, route, limit) {
  const ip = req.socket.remoteAddress ?? 'unknown';
  const key = `${ip}:${route}`;
  if (database?.consumeRateLimit) return database.consumeRateLimit(key, limit, AUTH_WINDOW_MS);
  const time = now();

  let entry = authRateLimits.get(key);

  if (!entry || entry.expiresAt <= time) {
    entry = { count: 0, expiresAt: time + AUTH_WINDOW_MS };
    authRateLimits.set(key, entry);
  }

  if (entry.count >= limit) return false;

  entry.count++;
  return true;
}

function securityEvent(type, req, accountId = null, metadata = {}) {
  const event = { id: id('security'), type, accountId, ip: req?.socket?.remoteAddress ?? 'system', timestamp: now(), metadata };
  state.securityEvents ??= [];
  state.securityEvents.push(event);
  state.securityEvents = state.securityEvents.slice(-5000);
  return event;
}

function economyAlert(type, accountId, metadata = {}) {
  state.economyAlerts ??= [];
  state.economyAlerts.push({ id: id('economy-alert'), type, accountId, timestamp: now(), metadata });
  state.economyAlerts = state.economyAlerts.slice(-5000);
}

function issueAuthToken(type, accountId) {
  const token = randomBytes(32).toString('base64url');
  state.authTokens[hash(token)] = { type, accountId, createdAt: now(), expiresAt: now() + 60 * 60 * 1000 };
  return token;
}

function consumeAuthToken(token, type) {
  if (typeof token !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(token)) return null;
  const key = hash(token);
  const record = state.authTokens[key];
  if (!record || record.type !== type || record.expiresAt <= now()) return null;
  delete state.authTokens[key];
  return record;
}

function securityTokenResponse(token) {
  return process.env.NODE_ENV !== 'production' && process.env.AUTH_EMAIL_MODE === 'console' ? { debugToken: token } : {};
}

const authCleanup = setInterval(() => {
  const time = now();

  for (const [key, entry] of authRateLimits) {
    if (entry.expiresAt <= time) authRateLimits.delete(key);
  }
}, AUTH_WINDOW_MS);

authCleanup.unref();

const deliveryUrl = process.env.AUTH_DELIVERY_URL && new URL(process.env.AUTH_DELIVERY_URL);
const deliveryKey = process.env.AUTH_DELIVERY_KEY;
if (deliveryUrl && (deliveryUrl.protocol !== 'https:' || !deliveryKey || !database)) {
  throw new Error('Auth delivery requires HTTPS, a service key and PostgreSQL');
}
const debugDelivery = process.env.NODE_ENV !== 'production' && process.env.AUTH_EMAIL_MODE === 'console';

async function deliver(message) {
  if (!deliveryUrl) return debugDelivery;
  try {
    const response = await fetch(deliveryUrl, {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(5000),
      headers: { authorization: 'Bearer ' + deliveryKey, 'content-type': 'application/json' },
      body: JSON.stringify(message),
    });
    await response.body?.cancel();
    return response.ok;
  } catch { return false; }
}

const previewRoutes = new Set([
  'POST /preview/v1/accounts/register', 'POST /preview/v1/accounts/login', 'POST /preview/v1/accounts/logout',
  'GET /preview/v1/taxi/active', 'POST /preview/v1/taxi/quote', 'POST /preview/v1/taxi/dispatch',
  'POST /preview/v1/taxi/cancel',
]);
const server = createServer(async (req, res) => {
  res.requestOrigin = req.headers.origin;
  metrics.requests += 1;
  const startedAt = performance.now();
  res.on('finish', () => {
    const durationMs = performance.now() - startedAt;
    metrics.durationMs += durationMs;
    if (durationMs >= Number(process.env.SLOW_REQUEST_MS ?? 250)) console.warn(JSON.stringify({ type: 'slow_request', method: req.method, status: res.statusCode, durationMs: Math.round(durationMs) }));
    if (durationMs >= Number(process.env.SLOW_REQUEST_MS ?? 250)) metrics.slowRequests += 1;
  });
  if (preview && res.requestOrigin && !ALLOWED_ORIGINS.has(res.requestOrigin))
    return fail(res,403,'forbidden','Untrusted preview origin.');
  if (req.method === 'OPTIONS') return send(res, 204, {});
  if (preview) {
    if (!previewRoutes.has(req.method + ' ' + req.url)) return fail(res,404,'not_found','Unknown preview route.');
    req.url = req.url.slice('/preview'.length);
  }
  if (!database) return dispatch(req, res);
  try {
    if (req.method === 'GET' && new URL(req.url, 'http://localhost').pathname === '/v1/taxi/active') {
      const key = sessionKeyFor(req);
      const snapshot = key && await activeSessionRide(database.pool,key,SESSION_TTL_MS);
      if (!snapshot) return fail(res,401,'unauthenticated','Sign in is required.');
      return send(res,200,{ok:true,...snapshot});
    }
    // Never wait for a network upload while holding database locks.
    if (['POST','DELETE'].includes(req.method)) req.parsedBody = await body(req);
    res.buffered = true;
    const response = await database.transaction(async (draft,client) => {
      await requests.run(draft, () => dispatch(req, res,client));
      return res.pending;
    }, defaultState(), hash((req.headers.authorization ?? '').slice(7)),
       typeof req.parsedBody?.token === 'string' ? hash(req.parsedBody.token) : null);
    if (response.afterCommit) {
      res.buffered = false;
      return await response.afterCommit();
    }
    if (res.delivery && response.status === 200) {
      const accepted = await deliver(res.delivery);
      if (!accepted) console.error('Auth delivery unavailable', res.delivery.type);
      if (res.delivery.type === 'email_verification' && response.body.account) response.body.verificationDelivery = accepted ? 'accepted' : 'unavailable';
      else if (!accepted) {
        res.buffered = false;
        return fail(res, 503, 'delivery_unavailable', 'Email delivery is temporarily unavailable.');
      }
    }
    res.buffered = false;
    send(res, response.status, response.body);
  } catch (error) {
    res.buffered = false;
    if (res.destroyed || res.writableEnded) return;
    if ([400,413].includes(error.status)) return fail(res, error.status, error.status === 413 ? 'payload_too_large' : 'invalid_request', error.message);
    console.error('Transaction failed', error.code ?? error.name);
    metrics.errors++;
    fail(res, 503, 'persistence_error', 'Unable to confirm the operation.');
  }
});

async function dispatch(req, res,client) {
  const url = new URL(req.url ?? '/', `http://${req.headers.host ?? 'localhost'}`);
  const parts = url.pathname.split('/').filter(Boolean);
  try {
    if (req.method === 'POST' && url.pathname.startsWith('/v1/accounts/') &&
        !['/v1/accounts/login','/v1/accounts/register','/v1/accounts/logout'].includes(url.pathname) &&
        !(await allowAuthRequest(req,'account-security',12))) {
      return fail(res,429,'rate_limited','Try again later.');
    }
    if (req.method === 'POST' && url.pathname === '/v1/accounts/register') {
      if (!(await allowAuthRequest(req, 'register', 3))) {
        res.setHeader('Retry-After', '60');
        securityEvent('rate_limit_denied', req, null, { route: 'register' });
        await save();
        return fail(res, 429, 'rate_limited', 'Too many registration attempts. Try again later.');
      }
      const input = await body(req);

      if (
        typeof input.email !== 'string' ||
        typeof input.password !== 'string' ||
        typeof input.displayName !== 'string'
      ) {
        return fail(res, 400, 'invalid_account', 'Valid account details are required.');
      }

      const normalizedEmail = input.email.trim().toLowerCase();
      const normalizedName = input.displayName.trim();
      if (preview && !/^taxi-[0-9a-f-]{36}@test\.invalid$/.test(normalizedEmail))
        return fail(res,400,'invalid_email','Synthetic preview accounts only.');

      if (
        normalizedEmail.length > 254 ||
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)
      ) {
        return fail(res, 400, 'invalid_email', 'Enter a valid email address.');
      }

      if (input.password.length < 12 || input.password.length > 128) {
        return fail(res, 400, 'invalid_password', 'Password must contain 12 to 128 characters.');
      }

      if (normalizedName.length < 3 || normalizedName.length > 40) {
        return fail(res, 400, 'invalid_name', 'Display name must contain 3 to 40 characters.');
      }
      const email = String(input.email).trim().toLowerCase(); if (Object.values(state.accounts).some((a) => a.email === email)) return fail(res, 409, 'account_exists', 'That email is already registered.');
      const accountId = id('acc');
      const salt = randomBytes(16).toString('hex');
      const passwordHash = (await hashPassword(input.password, salt, 32)).toString('hex');

      if (Object.values(state.accounts).some((a) => a.email === email)) {
        return fail(res, 409, 'account_exists', 'That email is already registered.');
      }
      state.accounts[accountId] = { id: accountId, email, displayName: String(input.displayName).trim(), password: `${salt}:${passwordHash}`, emailVerifiedAt: null, deletedAt: null, wallet: starter, inventory: {}, position: { x: -7.606047, z: -3.47727 }, revision: 0, savedAt: now(), positionDistrict: 'abuja-estate', vehicleOccupancy: null, employment: null, ownership: [], progression: { careerXp: 0, reputation: 0, lastMissionAt: 0 }, profile: { skinTone: null, clothColor: null, accessories: { fila: false, shades: false, chain: false }, pillar: 'celebrity', clout: 0, streetHeat: 0 }, wardrobe: { owned: ['m_starter_casual', 'm_starter_ankara', 'm_starter_kaftan'], selected: 'm_starter_casual' }, restaurantOrder: null, home: { homeId: 'starter_home_01', ownerId: accountId, address: 'No. 12, Wuse 2', lightsOn: false, storage: {}, storageCapacity: 60, guests: {} }, transactions: starter === 0 ? [] : [{ id: id('tx'), amount: starter, type: 'credit', description: 'Starter allowance', timestamp: now() }] };
      const verificationToken = issueAuthToken('email_verification', accountId);
      securityEvent('account_registered', req, accountId);
      await save();
      res.delivery = { type: 'email_verification', email, token: verificationToken };
      return loginResponse(res, state.accounts[accountId], { verificationRequired: true, ...securityTokenResponse(verificationToken) });
    }
    if (req.method === 'POST' && url.pathname === '/v1/accounts/login') {
      if (!(await allowAuthRequest(req, 'login', 5))) {
        res.setHeader('Retry-After', '60');
        securityEvent('rate_limit_denied', req, null, { route: 'login' });
        await save();
        return fail(res, 429, 'rate_limited', 'Too many login attempts. Try again later.');
      }
      const input = await body(req); const email = String(input?.email ?? '').trim().toLowerCase(); const a = Object.values(state.accounts).find((x) => x.email === email);
      if (!a || a.deletedAt) { securityEvent('login_failed', req, a?.id ?? null, { reason: 'invalid_account' }); await save(); return fail(res, 401, 'invalid_credentials', 'Email or password is incorrect.'); }
      const [salt, expected] = a.password.split(':'); const actual = (await hashPassword(String(input.password ?? ''), salt, 32)).toString('hex');
      if (!timingSafeEqual(Buffer.from(actual), Buffer.from(expected))) { securityEvent('login_failed', req, a.id, { reason: 'invalid_password' }); await save(); return fail(res, 401, 'invalid_credentials', 'Email or password is incorrect.'); }
      securityEvent('login_succeeded', req, a.id);
      return loginResponse(res, a);
    }
    if (req.method === 'POST' && url.pathname === '/v1/accounts/verify-email') {
      const input = await body(req); const record = consumeAuthToken(input?.token, 'email_verification');
      if (!record) return fail(res, 400, 'invalid_verification_token', 'That verification link is invalid or expired.');
      const a = state.accounts[record.accountId]; if (!a || a.deletedAt) return fail(res, 400, 'invalid_verification_token', 'That verification link is invalid or expired.');
      a.emailVerifiedAt = now(); securityEvent('email_verified', req, a.id); await save(); return send(res, 200, { ok: true, emailVerified: true });
    }
    if (req.method === 'POST' && (url.pathname === '/v1/accounts/password-recovery' || url.pathname === '/v1/accounts/recovery')) {
      const input = await body(req); const email = String(input?.email ?? '').trim().toLowerCase(); const a = Object.values(state.accounts).find((x) => x.email === email);
      if (!deliveryUrl && !debugDelivery) return fail(res,503,'delivery_unavailable','Recovery delivery is temporarily unavailable.');
      if (a && !a.deletedAt) {
        const token = issueAuthToken('password_recovery', a.id);
        res.delivery = { type: 'password_recovery', email, token };
        securityEvent('password_recovery_requested', req, a.id);
        await save();
        return send(res,200,{ok:true,message:'Recovery request received.',...securityTokenResponse(token)});
      }
      securityEvent('password_recovery_requested', req); return send(res,200,{ok:true,message:'Recovery request received.'});
    }
    if (req.method === 'POST' && url.pathname === '/v1/accounts/recover-deleted/request') {
      const input = await body(req); const email = String(input?.email ?? '').trim().toLowerCase(); const a = Object.values(state.accounts).find((x) => x.email === email && x.deletedAt);
      if (!deliveryUrl && !debugDelivery) return fail(res,503,'delivery_unavailable','Recovery delivery is temporarily unavailable.');
      if (a) {
        const token = issueAuthToken('account_recovery', a.id);
        res.delivery = { type: 'account_recovery', email, token };
        securityEvent('account_recovery_requested', req, a.id);
        await save();
        return send(res,200,{ok:true,message:'Recovery request received.',...securityTokenResponse(token)});
      }
      return send(res,200,{ok:true,message:'Recovery request received.'});
    }
    if (req.method === 'POST' && (url.pathname === '/v1/accounts/password-reset' || url.pathname === '/v1/accounts/recovery/confirm')) {
      const input = await body(req); const record = consumeAuthToken(input?.token, 'password_recovery');
      if (!record || typeof input?.password !== 'string' || input.password.length < 12 || input.password.length > 128) return fail(res, 400, 'invalid_recovery', 'The recovery token or new password is invalid.');
      const a = state.accounts[record.accountId]; if (!a || a.deletedAt) return fail(res, 400, 'invalid_recovery', 'The recovery token or new password is invalid.');
      const salt = randomBytes(16).toString('hex'); a.password = `${salt}:${(await hashPassword(input.password, salt, 32)).toString('hex')}`; for (const key of Object.keys(state.sessions)) if (state.sessions[key].accountId === a.id) delete state.sessions[key]; securityEvent('password_reset', req, a.id); await save(); return send(res, 200, { ok: true, message: 'Password updated. Sign in again.' });
    }
    if (req.method === 'GET' && url.pathname === '/v1/ops/metrics') {
      if (!process.env.OPS_METRICS_TOKEN || req.headers['x-ops-token'] !== process.env.OPS_METRICS_TOKEN) return fail(res, 404, 'not_found', 'Endpoint not found.');
      const snapshot = { ...metrics, uptimeSeconds: Math.round((now() - metrics.startedAt) / 1000), averageDurationMs: metrics.requests ? Math.round(metrics.durationMs / metrics.requests) : 0 };
      if (database) await database.recordMetric('request_average_duration_ms', snapshot.averageDurationMs);
      return send(res, 200, { ok: true, metrics: snapshot });
    }
    if (req.method === 'GET' && url.pathname === '/v1/ops/reconcile') {
      if (!process.env.OPS_METRICS_TOKEN || req.headers['x-ops-token'] !== process.env.OPS_METRICS_TOKEN) return fail(res, 404, 'not_found', 'Endpoint not found.');
      if (!database) return fail(res, 503, 'database_unavailable', 'Reconciliation requires PostgreSQL mode.');
      const accounts = await database.reconcile();
      return send(res, 200, { ok: true, balanced: accounts.every((account) => account.balanced), accounts });
    }
    if (req.method === 'GET' && url.pathname === '/v1/ops/security-events') {
      if (!process.env.OPS_METRICS_TOKEN || req.headers['x-ops-token'] !== process.env.OPS_METRICS_TOKEN) return fail(res, 404, 'not_found', 'Endpoint not found.');
      const limit = Math.min(500, Math.max(1, Number(url.searchParams.get('limit') ?? 100)));
      return send(res, 200, { ok: true, events: (state.securityEvents ?? []).slice(-limit) });
    }
    if (req.method === 'GET' && url.pathname === '/v1/ops/economy-alerts') {
      if (!process.env.OPS_METRICS_TOKEN || req.headers['x-ops-token'] !== process.env.OPS_METRICS_TOKEN) return fail(res, 404, 'not_found', 'Endpoint not found.');
      const limit = Math.min(500, Math.max(1, Number(url.searchParams.get('limit') ?? 100)));
      return send(res, 200, { ok: true, alerts: (state.economyAlerts ?? []).slice(-limit) });
    }
    if (req.method === 'POST' && url.pathname === '/v1/accounts/recover-deleted') {
      const input = await body(req); const record = consumeAuthToken(input?.token, 'account_recovery');
      if (!record) return fail(res, 400, 'invalid_recovery', 'That recovery link is invalid or expired.');
      const recovered = state.accounts[record.accountId]; if (!recovered?.deletedAt) return fail(res, 400, 'invalid_recovery', 'That recovery link is invalid or expired.');
      recovered.deletedAt = null; securityEvent('account_recovered', req, recovered.id); await save(); return send(res, 200, { ok: true, message: 'Account recovered.' });
    }
    const a = requireAccount(req, res); if (!a) return;
    if (preview && req.method === 'POST' &&
        ['/v1/taxi/dispatch','/v1/taxi/cancel'].includes(url.pathname)) {
      const input = await body(req);
      if (Object.keys(input).length !== 1 || typeof input.rideId !== 'string' ||
          !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(input.rideId))
        return fail(res,400,'invalid_request','Only a quote ID is accepted.');
      if (!(await allowAuthRequest(req,'taxi-action:'+a.id,30)))
        return fail(res,429,'rate_limited','Try again later.');
      if (url.pathname === '/v1/taxi/cancel') {
        const outcome = await cancelUnpaidRide(client,a,input.rideId);
        if (outcome !== 'cancelled') return fail(res,409,outcome,'Cannot cancel this pickup.');
        return send(res,200,{ok:true,ride:await activeRide(client,a.id),balance:a.wallet});
      }
      res.pending = {status:200,afterCommit:async () => {
        try {
          const {prepareDispatch} = await import('./taxiWorker.mjs');
          const assign = await prepareDispatch(database,input.rideId,a.id);
          const result = await database.transaction((draft,tx) => requests.run(draft,async () => {
            const owner = account(req);
            if (!owner || owner.id !== a.id) throw new Error('inactive_account');
            await assign(tx,owner);
            return {status:200,body:{ok:true,ride:await activeRide(tx,owner.id),balance:owner.wallet}};
          }),defaultState(),seatSession(req));
          return send(res,result.status,result.body);
        } catch (error) {
          if (error.message === 'inactive_account') return fail(res,401,'unauthenticated','Sign in again.');
          if (['unknown_ride','ride_closed','ride_active','blocked_spawn','no_pickup_route','stale_quote'].includes(error.message))
            return fail(res,409,error.message,'Pickup unavailable (' + error.message + '). Refresh the active ride. No charge.');
          throw error;
        }
      }};
      return;
    }
    if (client && ['/v1/taxi/quote','/v1/vehicles/occupancy','/v1/position',
        '/v1/position/transition','/v1/accounts'].includes(url.pathname)) {
      const ride = await activeRide(client,a.id);
      if (ride && (url.pathname === '/v1/vehicles/occupancy' || url.pathname === '/v1/taxi/quote' ||
          req.method === 'DELETE' || url.pathname === '/v1/position/transition' ||
          (ride.phase === 'paid' && url.pathname === '/v1/position')))
        return fail(res,409,'ride_active','Resume your taxi ride first.');
    }
    if (req.method === 'POST' && url.pathname === '/v1/taxi/quote') {
      const destination = await body(req);
      const keyed = req.headers['idempotency-key'] !== undefined;
      if (keyed && !client) return fail(res,503,'persistence_error','Online taxi storage unavailable.');
      if (keyed && !beginIdempotency(req,res,a,destination)) return;
      if (a.streetSeat || a.vehicleOccupancy) return fail(res,409,'vehicle_occupied','Exit your vehicle first.');
      if (!(await allowAuthRequest(req,'taxi-quote:'+a.id,30))) return fail(res,429,'rate_limited','Try again later.');
      // Estimates never reserve or debit. Release the snapshot lock before graph loading/search.
      const origin = {positionDistrict:a.positionDistrict,position:{...a.position}};
      const calculateQuote = async () => {
        const {quoteTaxi} = await import('./taxiRouting.mjs');
        const quote = quoteTaxi(origin,destination);
        if (!quote) return fail(res,400,'invalid_route','No supported taxi route from your saved position.');
        if (keyed) {
          // Routing runs outside the lock. Reauthenticate and check the origin before writing.
          res.buffered = true;
          const response = await database.transaction((draft,tx) => requests.run(draft,async () => {
            const currentAccount = requireAccount(req,res);
            if (!currentAccount) return res.pending;
            const op = beginIdempotency(req,res,currentAccount,destination);
            if (!op) return res.pending;
            if (currentAccount.id !== a.id || currentAccount.streetSeat || currentAccount.vehicleOccupancy ||
                currentAccount.positionDistrict !== origin.positionDistrict ||
                distance(currentAccount.position,origin.position) > 3 || await activeRide(tx,a.id)) {
              return {status:409,body:{ok:false,error:'stale_quote',message:'Position changed. Request a new quote.'}};
            }
            const rideId = await recordQuote(tx,currentAccount,destination,quote);
            const result = {ok:true,quote,rideId};
            storeIdempotency(op,result);
            return {status:200,body:result};
          }),defaultState(),seatSession(req),null);
          res.buffered = false;
          return send(res,response.status,response.body);
        }
        return send(res,200,{ok:true,quote});
      };
      if (!res.buffered) return await calculateQuote();
      res.pending = {status:200,afterCommit:calculateQuote};
      return;
    }
    if (req.method === 'POST' && url.pathname === '/v1/accounts/resend-verification') {
      if (a.emailVerifiedAt) return fail(res,409,'already_verified','Email already verified.');
      if (!deliveryUrl && !debugDelivery) return fail(res,503,'delivery_unavailable','Email delivery is unavailable.');
      const token = issueAuthToken('email_verification',a.id);
      res.delivery = { type:'email_verification', email:a.email, token };
      await save();
      return send(res,200,{ok:true,...securityTokenResponse(token)});
    }
    if (req.method === 'POST' && url.pathname === '/v1/accounts/profile') {
      const input = await body(req);
      if (account(req)?.id !== a.id) return fail(res,401,'unauthenticated','Sign in again.');
      const details = { ...a.details };
      for (const [key,value] of Object.entries(input)) {
        if (key === 'age' && Number.isInteger(value) && value >= 18 && value <= 120) details.age = value;
        else if (['location','state'].includes(key) && typeof value === 'string' && value.trim().length <= 100) details[key] = value.trim();
        else if (key !== 'displayName' || typeof value !== 'string' || value.trim().length < 3 || value.trim().length > 40) {
          return fail(res,400,'invalid_profile','Invalid profile field.');
        }
      }
      if (input.displayName) a.displayName = input.displayName.trim();
      a.details = details;
      await save();
      return send(res,200,{ok:true,account:accountView(a)});
    }

    a.progression ??= { careerXp: 0, reputation: 0, lastMissionAt: 0 };
    a.ownership ??= [];
    if (req.method === 'GET' && url.pathname === '/v1/careers') return send(res, 200, { ok: true, careers: Object.values(EMPLOYMENT_CATALOG), employment: a.employment, progression: a.progression });
    if (req.method === 'POST' && url.pathname === '/v1/employment/apply') {
      const input = await body(req);
      const operation = beginIdempotency(req,res,a,input);
      if (!operation) return;
      const career = lookup(EMPLOYMENT_CATALOG,input.career);
      if (!career) return fail(res, 400, 'invalid_career', 'That career is not registered.');
      if (a.progression.careerXp < career.qualificationXp) return fail(res, 403, 'qualification_required', 'Complete more career missions first.');
      if (a.employment?.careerId !== career.id) {
        a.employment = { careerId: career.id, title: career.title, salary: career.salary, hiredAt: now(), nextSalaryAt: now() + 86_400_000 };
      }
      const result = { ok:true, employment:a.employment };
      storeIdempotency(operation,result);
      await save();
      return send(res,200,result);
    }
    if (req.method === 'POST' && url.pathname === '/v1/employment/collect-salary') {
      const operation = beginIdempotency(req, res, a, {}); if (!operation) return;
      if (!a.employment) return fail(res, 409, 'not_employed', 'Apply for a career first.');
      if (now() < a.employment.nextSalaryAt) return fail(res, 409, 'salary_not_due', 'Your next salary is not due yet.');
      const previous = { wallet: a.wallet, employment: structuredClone(a.employment), transactions: [...a.transactions] };
      try { a.wallet += a.employment.salary; a.employment.nextSalaryAt = now() + 86_400_000; a.transactions.unshift({ id: id('tx'), amount: a.employment.salary, type: 'credit', description: `${a.employment.title} salary`, timestamp: now() }); const result = { ok: true, balance: a.wallet, employment: a.employment }; storeIdempotency(operation, result); await save(); return send(res, 200, result); } catch (error) { a.wallet = previous.wallet; a.employment = previous.employment; a.transactions = previous.transactions; delete state.idempotency[operation.storageKey]; throw error; }
    }
    if (req.method === 'GET' && url.pathname === '/v1/ownership') return send(res, 200, { ok: true, ownership: a.ownership, catalog: Object.values(OWNERSHIP_CATALOG) });
    if (req.method === 'POST' && url.pathname === '/v1/ownership/purchase') {
      const input = await body(req); const item = lookup(OWNERSHIP_CATALOG,input.itemId); if (!item) return fail(res, 404, 'unknown_asset', 'That ownership asset is not registered.');
      const operation = beginIdempotency(req, res, a, input); if (!operation) return;
      if (a.ownership.some((entry) => entry.itemId === item.id)) return fail(res, 409, 'already_owned', 'You already own that asset.');
      if (!Number.isSafeInteger(a.wallet) || a.wallet < item.price) return fail(res, 409, 'insufficient_funds', 'Not enough funds.');
      const previousWallet = a.wallet; const previousOwnership = [...a.ownership]; const previousTransactions = [...a.transactions];
      try { a.wallet -= item.price; const ownership = { ownershipId: id('ownership'), itemId: item.id, kind: item.kind, name: item.name, purchasedAt: now() }; a.ownership.push(ownership); a.transactions.unshift({ id: id('tx'), amount: -item.price, type: 'debit', description: `Ownership purchase: ${item.name}`, timestamp: now() }); const result = { ok: true, ownership, balance: a.wallet }; storeIdempotency(operation, result); await save(); return send(res, 200, result); } catch (error) { a.wallet = previousWallet; a.ownership = previousOwnership; a.transactions = previousTransactions; delete state.idempotency[operation.storageKey]; throw error; }
    }
    if (req.method === 'GET' && url.pathname === '/v1/missions') {
      const missions = Object.values(CAREER_MISSIONS).map((mission) => ({ ...mission, eligible: !coolingDown(a.id, mission) && a.progression.careerXp >= Math.max(0, (mission.difficulty - 1) * 20) }));
      return send(res, 200, { ok: true, missions, progression: a.progression });
    }
    if (req.method === 'POST' && parts[0] === 'v1' && parts[1] === 'missions' && parts[3] === 'accept') {
      const operation = beginIdempotency(req,res,a,await body(req));
      if (!operation) return;
      const mission = lookup(CAREER_MISSIONS,parts[2]); if (!mission) return fail(res, 404, 'unknown_mission', 'That mission is not registered.');
      if (coolingDown(a.id,mission)) return fail(res,409,'mission_cooldown','This mission is cooling down.');
      if (a.progression.careerXp < Math.max(0, (mission.difficulty - 1) * 20)) return fail(res, 403, 'mission_locked', 'Your career experience is too low.');
      if (Object.values(state.jobs).some((job) => job.accountId === a.id && ['accepted', 'collected'].includes(job.state))) return fail(res, 409, 'mission_active', 'Finish your current mission first.');
      const job = { attemptId: id('mission'), accountId: a.id, jobId: mission.id, state: 'accepted', objectiveIndex: 0, acceptedAt: now() }; state.jobs[job.attemptId] = job;
      const result = { ok:true, job, mission };
      storeIdempotency(operation,result);
      await save();
      return send(res,200,result);
    }
    if (req.method === 'POST' && parts[0] === 'v1' && parts[1] === 'missions' && parts[2] === 'attempts' && parts[4] === 'advance') {
      const input = await body(req);
      const operation = beginIdempotency(req,res,a,input);
      if (!operation) return;
      const job = state.jobs[parts[3]]; const mission = job && CAREER_MISSIONS[job.jobId]; if (!job || job.accountId !== a.id || !mission) return fail(res, 404, 'not_found', 'Mission attempt not found.');
      if (!job.attemptId.startsWith('mission_') || job.state !== 'accepted') return fail(res, 409, 'invalid_state', 'Mission is not active.');
      const objective = mission.objectives[job.objectiveIndex ?? 0]; if (!objective || a.positionDistrict !== objective.districtId || !near(a, { x: objective.x, z: objective.z }, objective.radius) || input?.districtId !== objective.districtId) { economyAlert('mission_objective_spoof_attempt', a.id, { attemptId: job.attemptId, objectiveId: objective?.id, requested: input }); return fail(res, 403, 'objective_not_reached', 'Reach the current mission objective first.'); }
      job.objectiveIndex++;
      const completed = job.objectiveIndex === mission.objectives.length;
      if (completed) {
        job.state = 'completed';
        job.completedAt = now();
        a.wallet += mission.reward;
        a.progression.careerXp += mission.xp;
        a.progression.reputation += mission.reputation;
        a.progression.lastMissionAt = job.completedAt;
        a.transactions.unshift({ id:id('tx'), amount:mission.reward, type:'credit',
          description:mission.title + ' reward', timestamp:job.completedAt, attemptId:job.attemptId });
      }
      const result = { ok:true, job, completed, balance:a.wallet, progression:a.progression };
      storeIdempotency(operation,result);
      await save();
      return send(res,200,result);
    }

    if (req.method === 'POST' && url.pathname === '/v1/accounts/logout') {
      const token = req.headers.authorization.slice(7);
      const sessionKey = hash(token);
      const previousSession = state.sessions[sessionKey];

      delete state.sessions[sessionKey];
      securityEvent('logout', req, a.id);

      try {
        await save();
      } catch (error) {
        state.sessions[sessionKey] = previousSession;
        throw error;
      }

      return send(res, 200, { ok: true, message: 'Signed out successfully.' });
    }
    if (req.method === 'DELETE' && url.pathname === '/v1/accounts') {
      const input = await body(req);
      if (typeof input.password !== 'string' || input.password.length === 0) return fail(res, 400, 'password_required', 'Enter your password to delete the account.');
      const [salt, expected] = a.password.split(':'); const actual = (await hashPassword(input.password, salt, 32)).toString('hex');
      if (!timingSafeEqual(Buffer.from(actual), Buffer.from(expected))) return fail(res, 403, 'invalid_password', 'The password is incorrect.');
      a.deletedAt = now(); securityEvent('account_deleted', req, a.id); for (const key of Object.keys(state.sessions)) if (state.sessions[key].accountId === a.id) delete state.sessions[key]; await save(); return send(res, 200, { ok: true, message: 'Account deleted.' });
    }
    if (url.pathname === '/v1/checkpoint' && ['GET','POST'].includes(req.method)) {
      if (req.method === 'POST') {
        const input = await body(req);
        if (input.version !== 1 || Object.keys(input).some(k => !['version','revision','resume'].includes(k))
            || !Number.isSafeInteger(input.revision) || (input.resume !== undefined && typeof input.resume !== 'boolean')) {
          return fail(res,400,'invalid_checkpoint','Only a version and revision may be submitted with resume.');
        }
        const op = beginIdempotency(req,res,a,input);
        if (!op) return;
        if (input.revision !== (a.revision ?? 0)) return fail(res,409,'stale_checkpoint','Reload your latest checkpoint.');
        const recovery = input.resume && client ? await recoverRide(client,a) : null;
        if (recovery === 'active') return fail(res,409,'ride_active','Your taxi ride is still active.');
        if (input.resume) {
          a.vehicleOccupancy = null;
          if (a.streetSeat) a.streetSeat.session = seatSession(req);
          transitionState.delete(a.id);
        }
        touchWorld(a);
        const result = {ok:true,checkpoint:checkpoint(a),...(recovery === 'refunded'
          ? {taxiRefund:{balance:a.wallet,transaction:a.transactions[0]}} : {})};
        storeIdempotency(op,result);
        await save();
        return send(res,200,result);
      }
      return send(res,200,{ok:true,checkpoint:checkpoint(a),account:accountView(a),
        transactions:a.transactions,dineIn:a.restaurantOrder?.status === 'served' ? a.restaurantOrder : null});
    }
    if (req.method === 'POST' && url.pathname === '/v1/position/transition') {
      const input = await body(req); const from = String(input?.fromDistrict ?? a.positionDistrict ?? 'abuja-estate'); const to = String(input?.toDistrict ?? '');
      if (!CONNECTED_DISTRICTS.has(`${from}:${to}`) || from !== (a.positionDistrict ?? 'abuja-estate')) return fail(res, 409, 'invalid_transition', 'That road transition is not available.');
      if (a.streetSeat && (a.streetSeat.session !== seatSession(req) || a.streetSeat.seat !== 'driver'))
        return fail(res,403,'not_driver','Only the current driver can cross.');
      if (a.vehicleOccupancy || !near(a,gate[from],16)) return fail(res,409,'invalid_crossing','Approach the Estate Link gate first.');
      transitionState.set(a.id, { from, to, expiresAt: now() + 15_000 }); securityEvent('district_transition_authorized', req, a.id, { from, to }); return send(res, 200, { ok: true, fromDistrict: from, toDistrict: to, expiresInMs: 15_000 });
    }
    if (req.method === 'POST' && url.pathname === '/v1/vehicles/occupancy') {
      const input = await body(req); const vehicleId = String(input?.vehicleId ?? ''); const action = String(input?.action ?? '');
      if (Object.hasOwn(streetOrigins,vehicleId)) {
        const operation = beginIdempotency(req,res,a,input);
        if (!operation) return;
        a.streetCars ??= {};
        const car = a.streetCars[vehicleId] ?? streetOrigin(vehicleId);
        if (action === 'enter') {
          if (a.streetSeat || a.vehicleOccupancy) return fail(res,409,'vehicle_occupied','Exit the current vehicle first.');
          if (!['driver','front_passenger'].includes(input.seat)) return fail(res,400,'invalid_seat','Choose an available seat.');
          if (car.districtId !== a.positionDistrict || car.districtId !== input.districtId || !near(a,car,3))
            return fail(res,409,'vehicle_too_far','Move to the vehicle first.');
          a.streetCars[vehicleId] = car;
          a.streetSeat = {vehicleId,seat:input.seat,session:seatSession(req)};
          a.position = {x:car.x,z:car.z};
          a.yaw = car.yaw;
          movementState.set(a.id,{...a.position,districtId:car.districtId,timestamp:now()});
        } else if (action === 'exit') {
          if (a.streetSeat?.vehicleId !== vehicleId || a.streetSeat.session !== seatSession(req))
            return fail(res,403,'seat_mismatch','This session does not hold the seat.');
          a.streetSeat = null;
        } else return fail(res,400,'invalid_action','Unknown vehicle action.');
        touchWorld(a);
        const result = {ok:true,vehicleId,pose:car};
        storeIdempotency(operation,result);
        await save();
        return send(res,200,result);
      }
      if (a.streetSeat) return fail(res,409,'vehicle_occupied','Exit the current vehicle first.');
      if (vehicleId !== 'p11' || !['enter', 'exit'].includes(action)) return fail(res, 403, 'vehicle_not_authorized', 'That vehicle is not authorized for this account.');
      if (action === 'enter') {
        const position = movementState.get(a.id) ?? { x: a.position?.x ?? 0, z: a.position?.z ?? 0, districtId: a.positionDistrict ?? 'abuja-estate' };
        if (position.districtId !== 'abuja-estate' || distance(position,parked)>3) return fail(res,409,'vehicle_too_far','Move to the parked car first.');
        if (input?.districtId !== position.districtId || !Number.isFinite(input?.x) || !Number.isFinite(input?.z) || Math.hypot(input.x - position.x, input.z - position.z) > 5) return fail(res, 409, 'vehicle_too_far', 'Move to the vehicle before entering it.');
        if (a.vehicleOccupancy) return fail(res, 409, 'vehicle_occupied', 'You are already in a vehicle.');
        touchWorld(a);
        a.vehicleOccupancy = { instanceId: vehicleId, districtId: position.districtId, enteredAt: now() }; securityEvent('vehicle_enter_authorized', req, a.id, { vehicleId }); await save(); return send(res, 200, { ok: true, vehicleId });
      }
      if (!a.vehicleOccupancy || a.vehicleOccupancy.instanceId !== vehicleId) return fail(res, 409, 'vehicle_not_occupied', 'You are not in that vehicle.');
      touchWorld(a);
      a.vehicleOccupancy = null; securityEvent('vehicle_exit_authorized', req, a.id, { vehicleId }); await save(); return send(res, 200, { ok: true, vehicleId });
    }
    if (req.method === 'GET' && url.pathname === '/v1/session') return send(res, 200, { ok: true, account: accountView(a) });
    if (req.method === 'GET' && url.pathname === '/v1/profile') return send(res, 200, { ok: true, profile: a.profile ?? {} });
    if (req.method === 'POST' && url.pathname === '/v1/profile/appearance') {
      const input = await body(req);
      if (account(req)?.id !== a.id) {
        return fail(res, 401, 'unauthenticated', 'Sign in is required.');
      }

      const operation = beginIdempotency(req, res, a, input);
      if (!operation) return;
 a.profile ??= { skinTone: null, clothColor: null, accessories: { fila: false, shades: false, chain: false }, pillar: 'celebrity', clout: 0, streetHeat: 0 };
      if (input?.skinTone !== undefined) a.profile.skinTone = input.skinTone === null ? null : String(input.skinTone); if (input?.clothColor !== undefined) a.profile.clothColor = input.clothColor === null ? null : String(input.clothColor);
      const result = { ok: true, profile: a.profile }; storeIdempotency(operation, result); await save(); return send(res, 200, result);
    }
    if (req.method === 'POST' && url.pathname === '/v1/profile/accessory') {
      const input = await body(req);  const kind = String(input?.kind ?? '');  if (!['fila', 'shades', 'chain'].includes(kind)) return fail(res, 400, 'invalid_accessory', 'That accessory is not available.');
      if (account(req)?.id !== a.id) {
        return fail(res, 401, 'unauthenticated', 'Sign in is required.');
      }

      const operation = beginIdempotency(req, res, a, input);
      if (!operation) return;
 a.profile ??= { skinTone: null, clothColor: null, accessories: { fila: false, shades: false, chain: false }, pillar: 'celebrity', clout: 0, streetHeat: 0 }; a.profile.accessories[kind] = Boolean(input?.equipped); const result = { ok: true, profile: a.profile }; storeIdempotency(operation, result); await save(); return send(res, 200, result);
    }
    if (req.method === 'POST' && url.pathname === '/v1/profile/pillar') {
      const input = await body(req);  const pillar = String(input?.pillar ?? '');  if (!['celebrity', 'politician', 'mogul', 'cartel', 'security'].includes(pillar)) return fail(res, 400, 'invalid_pillar', 'That pillar is not available.');
      if (account(req)?.id !== a.id) {
        return fail(res, 401, 'unauthenticated', 'Sign in is required.');
      }

      const operation = beginIdempotency(req, res, a, input);
      if (!operation) return;
 a.profile ??= { skinTone: null, clothColor: null, accessories: { fila: false, shades: false, chain: false }, pillar: 'celebrity', clout: 0, streetHeat: 0 }; a.profile.pillar = pillar; const result = { ok: true, profile: a.profile }; storeIdempotency(operation, result); await save(); return send(res, 200, result);
    }
    if (req.method === 'POST' && url.pathname === '/v1/position') {
      const input = await body(req);
      if (!Number.isFinite(input?.x) || !Number.isFinite(input?.z)) return fail(res, 400, 'invalid_position', 'Position must be finite.');
      if (input.yaw !== undefined && !Number.isFinite(input.yaw)) return fail(res,400,'invalid_position','Invalid heading.');
      if (a.streetSeat && a.streetSeat.session !== seatSession(req)) return fail(res,403,'seat_mismatch','Resume this world before driving.');
      const result = acceptMovement(a, input.x, input.z, String(input?.districtId ?? a.positionDistrict ?? 'abuja-estate'), input?.vehicleId ? String(input.vehicleId) : null);
      if (result.ok && input.yaw !== undefined) a.yaw = Math.atan2(Math.sin(input.yaw),Math.cos(input.yaw));
      if (result.ok && a.streetSeat?.seat === 'driver') {
        a.streetCars[a.streetSeat.vehicleId] = {...a.position,districtId:a.positionDistrict,yaw:a.yaw};
      }
      if (!result.ok) return send(res, 409, { ok: false, error: result.error, message: result.message,
        acceptedPosition: a.streetSeat ? {...a.position,districtId:a.positionDistrict,yaw:a.yaw} : result.acceptedPosition });
      return send(res, 200, result);
    }
    if (req.method === 'GET' && url.pathname === '/v1/wallet') return send(res, 200, { ok: true, balance: a.wallet, transactions: a.transactions });
    if (req.method === 'GET' && url.pathname === '/v1/inventory') return send(res, 200, { ok: true, inventory: a.inventory });
    if (req.method === 'POST' && url.pathname === '/v1/shops/mama-chidi/checkout') {
      const input = await body(req); if (account(req)?.id !== a.id) {
        return fail(res, 401, 'unauthenticated', 'Sign in is required.');
      }

      const operation = beginIdempotency(req, res, a, input);
      if (!operation) return;
      if (!near(a, { x: 0, z: 0 }, 3)) return fail(res, 403, 'too_far', 'Move closer to the shop counter.');
      const lines = Array.isArray(input?.lines) ? input.lines : []; if (!lines.length) return fail(res, 400, 'empty_basket', 'Your basket is empty.');
      let total = 0; const receiptLines = [];
      if (!validLines(lines, Infinity)) return fail(res,400,'invalid_quantity','Invalid or duplicate order lines.');
      for (const line of lines) { const item = lookup(SHOP_ITEMS,line.itemId); const quantity = Number(line?.quantity); if (!item || !Number.isInteger(quantity) || quantity < 1 || quantity > 10) return fail(res, 400, item ? 'invalid_quantity' : 'unknown_item', 'That basket line is invalid.'); const lineTotal = item[1] * quantity; total += lineTotal; receiptLines.push({ itemId: line.itemId, itemName: item[0], quantity, unitPrice: item[1], lineTotal }); }
      if (total > a.wallet) return fail(res, 409, 'insufficient_funds', 'Not enough funds.');
      a.wallet -= total; for (const line of receiptLines) a.inventory[line.itemId] = (a.inventory[line.itemId] ?? 0) + line.quantity;
       const transactionId = id('tx'); const receipt = { ok: true, receipt: { receiptId: id('receipt'), shopId: 'mama_chidi', lines: receiptLines, total, balanceAfter: a.wallet, timestamp: now(), transactionId } }; a.transactions.unshift({ id: transactionId, amount: -total, type: 'debit', description: 'Mama Chidi shop purchase', timestamp: now() }); storeIdempotency(operation, receipt); await save(); return send(res, 200, receipt);
    }
    if (req.method === 'POST' && url.pathname === '/v1/restaurants/iya-bisi/orders') {
      const input = await body(req); if (account(req)?.id !== a.id) {
        return fail(res, 401, 'unauthenticated', 'Sign in is required.');
      }

      const operation = beginIdempotency(req, res, a, input);
      if (!operation) return;
      if (!near(a, { x: 0, z: 0 }, 4)) return fail(res, 403, 'too_far', 'Move closer to the restaurant counter.');
      const lines = Array.isArray(input?.lines) ? input.lines : []; const fulfilment = input?.fulfilment; if (!lines.length || !['takeaway', 'dine_in'].includes(fulfilment)) return fail(res, 400, 'empty_basket', 'Choose at least one valid menu item.');
      if (fulfilment === 'dine_in' && a.restaurantOrder?.status === 'served') return fail(res, 409, 'invalid_state', 'Finish your current dine-in meal first.');
      let total = 0; const receiptLines = []; const remaining = {};
      if (!validLines(lines, 20)) return fail(res,400,'invalid_quantity','Invalid or duplicate order lines.');
      for (const line of lines) { const item = lookup(RESTAURANT_ITEMS,line.itemId); const quantity = Number(line?.quantity); if (!item || !Number.isInteger(quantity) || quantity < 1 || quantity > 10) return fail(res, 400, 'invalid_quantity', 'That order line is invalid.'); total += item[1] * quantity; receiptLines.push({ itemId: line.itemId, itemName: item[0], quantity, unitPrice: item[1], lineTotal: item[1] * quantity }); remaining[line.itemId] = (remaining[line.itemId] ?? 0) + quantity; }
      if (total > a.wallet) return fail(res, 409, 'insufficient_funds', 'Not enough funds.');
      a.wallet -= total; const transactionId = id('tx'); const receipt = { receiptId: id('receipt'), shopId: 'iya_bisi_kitchen', lines: receiptLines, total, balanceAfter: a.wallet, timestamp: now(), transactionId, fulfilment, ...(fulfilment === 'dine_in' ? { tableId: 't1' } : {}) };
      if (fulfilment === 'takeaway') for (const line of receiptLines) a.inventory[line.itemId] = (a.inventory[line.itemId] ?? 0) + line.quantity;
      else a.restaurantOrder = { orderId: id('order'), receiptId: receipt.receiptId, tableId: 't1', remaining, status: 'served', createdAt: now() };
       a.transactions.unshift({ id: transactionId, amount: -total, type: 'debit', description: 'Iya Bisi restaurant order', timestamp: now() }); const result = { ok: true, receipt, inventory: a.inventory, ...(a.restaurantOrder ? { dineIn: a.restaurantOrder } : {}) }; storeIdempotency(operation, result); await save(); return send(res, 200, result);
    }
    if (req.method === 'GET' && url.pathname === '/v1/restaurants/iya-bisi/dine-in') return send(res, 200, { ok: true, dineIn: a.restaurantOrder?.status === 'served' ? a.restaurantOrder : null });
    if (req.method === 'POST' && parts[0] === 'v1' && parts[1] === 'restaurants' && parts[2] === 'dine-in' && parts[4] === 'eat') {
      const input = await body(req);

      if (account(req)?.id !== a.id) {
        return fail(res, 401, 'unauthenticated', 'Sign in is required.');
      }

      const operation = beginIdempotency(req, res, a, input);
      if (!operation) return;
 const order = a.restaurantOrder; if (!order || order.orderId !== parts[3] || order.status !== 'served') return fail(res, 409, 'invalid_state', 'No active dine-in order.'); const itemId = String(input?.itemId ?? ''); const left = lookup(order.remaining,itemId) ?? 0; if (!left) return fail(res, 409, 'invalid_state', 'That portion is finished.'); order.remaining[itemId] = left - 1; if (!order.remaining[itemId]) delete order.remaining[itemId]; const finished = Object.keys(order.remaining).length === 0; if (finished) order.status = 'finished'; const result = { ok: true, itemId, left: left - 1, finished }; storeIdempotency(operation, result); await save(); return send(res, 200, result);
    }
    if (req.method === 'POST' && parts[0] === 'v1' && parts[1] === 'restaurants' && parts[2] === 'dine-in' && parts[4] === 'pack') {
      const input = await body(req);

      if (account(req)?.id !== a.id) {
        return fail(res, 401, 'unauthenticated', 'Sign in is required.');
      }

      const operation = beginIdempotency(req, res, a, input);
      if (!operation) return;
 const order = a.restaurantOrder; if (!order || order.orderId !== parts[3] || order.status !== 'served') return fail(res, 409, 'invalid_state', 'No active dine-in order.'); for (const [itemId, quantity] of Object.entries(order.remaining)) a.inventory[itemId] = (a.inventory[itemId] ?? 0) + quantity; order.status = 'packed'; const result = { ok: true, packed: true, inventory: a.inventory }; storeIdempotency(operation, result); await save(); return send(res, 200, result);
    }
    if (req.method === 'POST' && url.pathname === '/v1/wardrobe/buy') {
      const input = await body(req);   if (account(req)?.id !== a.id) {
        return fail(res, 401, 'unauthenticated', 'Sign in is required.');
      }

      const operation = beginIdempotency(req, res, a, input);
      if (!operation) return;
 const outfit = lookup(OUTFITS,input.outfitId); if (!outfit) return fail(res, 404, 'unknown_item', 'That outfit is not available.'); if (a.wardrobe.owned.includes(input.outfitId)) return fail(res, 409, 'already_owned', 'You already own that outfit.'); if (a.wallet < outfit[1]) return fail(res, 409, 'insufficient_funds', 'Not enough funds.'); a.wallet -= outfit[1];
      a.transactions.unshift({
        id: id('tx'),
        amount: -outfit[1],
        type: 'debit',
        description: `Wardrobe purchase: ${outfit[0]}`,
        timestamp: now()
      });
       a.wardrobe.owned.push(input.outfitId); a.wardrobe.selected = input.outfitId; const result = { ok: true, outfitId: input.outfitId, price: outfit[1], balance: a.wallet, wardrobe: a.wardrobe }; storeIdempotency(operation, result); await save(); return send(res, 200, result);
    }
    if (req.method === 'POST' && url.pathname === '/v1/wardrobe/select') { const input = await body(req); if (!a.wardrobe.owned.includes(input?.outfitId)) return fail(res, 409, 'not_owned', 'Buy that outfit first.'); a.wardrobe.selected = input.outfitId; await save(); return send(res, 200, { ok: true, wardrobe: a.wardrobe }); }
    if (req.method === 'POST' && parts[0] === 'v1' && parts[1] === 'inventory' && parts[3] === 'consume') {
      const itemId = parts[2]; const input = await body(req);

      if (account(req)?.id !== a.id) {
        return fail(res, 401, 'unauthenticated', 'Sign in is required.');
      }

      const operation = beginIdempotency(req, res, a, input);
      if (!operation) return;

      const left = lookup(a.inventory,itemId);
      if (!Number.isSafeInteger(left) || left < 1) return fail(res, 409, 'invalid_state', 'That item is not in your inventory.');
       const result = { ok: true, itemId, left: left - 1 }; a.inventory[itemId] = result.left; if (!result.left) delete a.inventory[itemId]; storeIdempotency(operation, result); await save(); return send(res, 200, result);
    }
    if (req.method === 'POST' && url.pathname === '/v1/wallet/transfer') {
      const input = await body(req);
      if (account(req)?.id !== a.id) {
        return fail(res, 401, 'unauthenticated', 'Sign in is required.');
      }

      const operation = beginIdempotency(req, res, a, input);
      if (!operation) return;

      const amount = input.amount;

      if (!Number.isSafeInteger(amount) || amount <= 0) {
        return fail(res, 400, 'invalid_amount', 'Enter a valid whole amount above zero.');
      }

      const accounts = Object.values(state.accounts);

      const matches = input.recipientId
        ? accounts.filter(x => x.id === input.recipientId)
        : input.recipientEmail
          ? accounts.filter(x => x.email === String(input.recipientEmail).trim().toLowerCase())
          : accounts.filter(x => x.displayName === input.recipientName);

      if (!matches.length && input.recipientName) {
        matches.push(...accounts.filter(x => x.displayName === input.recipientName));
      }

      if (matches.length !== 1 || matches[0].deletedAt || matches[0].id === a.id) {
        return fail(res, 404, 'invalid_recipient', 'A unique recipient account is required.');
      }

      const target = matches[0];

      if (!Number.isSafeInteger(a.wallet) ||
          !Number.isSafeInteger(target.wallet) ||
          a.wallet < 0 || target.wallet < 0 ||
          !Number.isSafeInteger(target.wallet + amount)) {
        return fail(res, 409, 'invalid_balance', 'Account balance is invalid.');
      }

      if (amount > a.wallet) {
        return fail(res, 409, 'insufficient_funds', 'Not enough funds.');
      }

      const transactionId = id('tx');
      const timestamp = now();
      const senderBalance = a.wallet;
      const receiverBalance = target.wallet;
      const senderTransactions = [...a.transactions];
      const receiverTransactions = [...target.transactions];

      try {
        a.wallet -= amount;
        target.wallet += amount;

        a.transactions.unshift({
          id: transactionId,
          amount: -amount,
          type: 'debit',
          description: `Transfer to ${target.displayName}`,
          timestamp
        });

        target.transactions.unshift({
          id: transactionId,
          amount,
          type: 'credit',
          description: `Transfer from ${a.displayName}`,
          timestamp
        });

        const result = {
          ok: true,
          transactionId,
          balance: a.wallet
        };

        storeIdempotency(operation, result);
         await save();

        return send(res, 200, result);
      } catch (error) {
        a.wallet = senderBalance;
        target.wallet = receiverBalance;
        a.transactions = senderTransactions;
        target.transactions = receiverTransactions;
        delete state.idempotency[operation.storageKey];
        throw error;
      }
    }

if (req.method === 'GET' && url.pathname === '/v1/home') return send(res, 200, { ok: true, home: a.home });
    if (req.method === 'POST' && parts[0] === 'v1' && parts[1] === 'home' && parts[2] === 'storage' && ['deposit', 'withdraw'].includes(parts[3])) {
      const input = await body(req);
      if (account(req)?.id !== a.id) {
        return fail(res, 401, 'unauthenticated', 'Sign in is required.');
      }

      const operation = beginIdempotency(req, res, a, input);
      if (!operation) return;

      if (!near(a, { x: 0, z: 0 }, 3)) return fail(res, 403, 'too_far', 'Move closer to your home storage.');
      const itemId = String(input?.itemId ?? ''); const quantity = Number(input?.quantity); if (!SHOP_ITEMS[itemId] || !Number.isInteger(quantity) || quantity < 1 || quantity > 20) return fail(res, 400, 'invalid_quantity', 'Storage quantity is invalid.');
      const bag = a.inventory[itemId] ?? 0; const stored = a.home.storage[itemId] ?? 0; const used = Object.values(a.home.storage).reduce((sum, value) => sum + value, 0);
      if (parts[3] === 'deposit') { if (quantity > bag) return fail(res, 409, 'not_enough_items', 'You do not have enough of that item.'); if (used + quantity > a.home.storageCapacity) return fail(res, 409, 'storage_full', 'Your home storage is full.'); a.inventory[itemId] = bag - quantity; if (!a.inventory[itemId]) delete a.inventory[itemId]; a.home.storage[itemId] = stored + quantity; }
      else { if (quantity > stored) return fail(res, 409, 'not_enough_items', 'Your home does not contain enough of that item.'); a.home.storage[itemId] = stored - quantity; if (!a.home.storage[itemId]) delete a.home.storage[itemId]; a.inventory[itemId] = bag + quantity; }
       const result = { ok: true, itemId, carried: a.inventory[itemId] ?? 0, stored: a.home.storage[itemId] ?? 0, inventory: a.inventory, storage: a.home.storage }; storeIdempotency(operation, result); await save(); return send(res, 200, result);
    }
    if (req.method === 'POST' && url.pathname === '/v1/home/lights') { if (!near(a, { x: 0, z: 0 }, 3)) return fail(res, 403, 'too_far', 'Move closer to the light switch.'); const input = await body(req); a.home.lightsOn = Boolean(input?.on); await save(); return send(res, 200, { ok: true, lightsOn: a.home.lightsOn }); }
    if (req.method === 'POST' && parts[0] === 'v1' && parts[1] === 'home' && parts[2] === 'guests') {
      const guestId = parts[3]; const input = await body(req); const guest = state.accounts[guestId]; if (!guest || guest.id === a.id) return fail(res, 404, 'invalid_guest', 'Guest account was not found.');
       a.home.guests[guestId] = { canEnter: Boolean(input?.canEnter) }; await save(); return send(res, 200, { ok: true, guestId, canEnter: a.home.guests[guestId].canEnter });
    }
    if (req.method === 'GET' && url.pathname === '/v1/jobs') return send(res, 200, { ok: true, jobs: Object.values(state.jobs).filter((j) => j.accountId === a.id) });
    if (req.method === 'POST' && parts[0] === 'v1' && parts[1] === 'jobs' && parts[3] === 'accept' && parts.length === 4) {
      const input = await body(req);

      if (account(req)?.id !== a.id) {
        return fail(res, 401, 'unauthenticated', 'Sign in is required.');
      }

      const operation = beginIdempotency(req, res, a, input);
      if (!operation) return;

      const jobId = parts[2];

      if (jobId !== 'job_parcel_01') {
        return fail(res, 404, 'unknown_job', 'This job is not registered.');
      }

      if (coolingDown(a.id,CAREER_MISSIONS[jobId])) return fail(res,409,'mission_cooldown','This mission is cooling down.');
      if (Object.values(state.jobs).some(j =>
        j.accountId === a.id &&
        ['accepted', 'collected'].includes(j.state)
      )) {
        return fail(res, 409, 'job_already_active', 'Finish or cancel your current job first.');
      }

      const job = {
        attemptId: id('attempt'),
        accountId: a.id,
        jobId,
        state: 'accepted',
        acceptedAt: now()
      };

      const result = { ok: true, job };

      try {
        state.jobs[job.attemptId] = job;
        storeIdempotency(operation, result);
        await save();
      } catch (error) {
        delete state.jobs[job.attemptId];
        delete state.idempotency[operation.storageKey];
        throw error;
      }

      return send(res, 200, result);
    }

    if (req.method === 'POST' && parts[0] === 'v1' && parts[1] === 'jobs' && parts[2] === 'attempts' && parts.length === 5) {
      const input = await body(req);

      if (account(req)?.id !== a.id) {
        return fail(res, 401, 'unauthenticated', 'Sign in is required.');
      }

      const operation = beginIdempotency(req, res, a, input);
      if (!operation) return;

      const job = state.jobs[parts[3]];
      const action = parts[4];

      if (!job || job.accountId !== a.id) {
        return fail(res, 404, 'not_found', 'Job attempt not found.');
      }

      if (!['collect', 'deliver', 'cancel'].includes(action)) {
        return fail(res, 404, 'not_found', 'Unknown job action.');
      }

      if ((job.attemptId.startsWith('mission_') || job.jobId !== 'job_parcel_01') && action !== 'cancel') {
        return fail(res, 409, 'invalid_job', 'This job is no longer authorized.');
      }

      const points = {
        collect: { x: 0, z: 0 },
        deliver: { x: 40, z: 16 }
      };

      if (action !== 'cancel' && (a.positionDistrict !== 'abuja-estate' || !near(a, points[action]))) {
        return fail(res, 403, 'too_far', 'Move closer to the objective.');
      }

      const validAction =
        (action === 'collect' && job.state === 'accepted') ||
        (action === 'deliver' && job.state === 'collected') ||
        (action === 'cancel' && ['accepted', 'collected'].includes(job.state));

      if (!validAction) {
        return fail(res, 409, 'invalid_state', 'That job action is not valid now.');
      }

      const definition = CAREER_MISSIONS[job.jobId];
      const reward = definition?.reward;

      if (action === 'deliver') {
        if (a.transactions.some(tx => tx.attemptId === job.attemptId && tx.type === 'credit')) {
          return fail(res, 409, 'already_paid', 'This mission has already been paid.');
        }

        if (!Number.isSafeInteger(a.wallet) ||
            a.wallet < 0 ||
            !Number.isSafeInteger(a.wallet + reward)) {
          return fail(res, 409, 'invalid_balance', 'Account balance is invalid.');
        }
      }

      const previousJob = structuredClone(job);
      const previousProgression = { ...a.progression };
      const previousBalance = a.wallet;
      const previousTransactions = [...a.transactions];

      let result;

      try {
        if (action === 'collect') {
          job.state = 'collected';
          job.collectedAt = now();
        } else if (action === 'cancel') {
          job.state = 'cancelled';
          job.cancelledAt = now();
        } else {
          job.state = 'delivered';
          job.deliveredAt = now();
          a.progression.careerXp += definition.xp;
          a.progression.reputation += definition.reputation;
          a.progression.lastMissionAt = job.deliveredAt;

          a.wallet += reward;

          a.transactions.unshift({
            id: id('tx'),
            amount: reward,
            type: 'credit',
            description: 'Parcel delivery wage',
            timestamp: now(),
            attemptId: job.attemptId
          });
        }

        result = { ok: true, job, balance: a.wallet };

        storeIdempotency(operation, result);
        await save();

      } catch (error) {
        state.jobs[job.attemptId] = previousJob;
        a.progression = previousProgression;
        a.wallet = previousBalance;
        a.transactions = previousTransactions;
        delete state.idempotency[operation.storageKey];
        throw error;
      }

      return send(res, 200, result);
    }

    return fail(res, 404, 'not_found', 'Endpoint not found.');
  } catch (error) {
    metrics.errors += 1;
    if (res.destroyed || res.writableEnded) return;
    if (error.status === 413) return fail(res, 413, 'payload_too_large', error.message);
    if (error.status === 400) return fail(res, 400, 'invalid_request', error.message);
    console.error('Request failed',error.code ?? error.name);
    return fail(res, 500, 'server_error', 'The server could not complete that request.');
  }
}

async function loginResponse(res, a, extra = {}) { const token = randomBytes(32).toString('base64url'); state.sessions[hash(token)] = { accountId: a.id, createdAt: now() }; await save(); return send(res, 200, { ok: true, token, account: accountView(a), ...extra }); }

async function startServer() {
  if (database) {
    if (preview) {
      const {rows:[target]} = await database.pool.query(`SELECT current_database()='naija_disposable'
        AND inet_server_addr() = '127.0.0.1'::inet AND current_schema() ~ '^test_[0-9a-f]{32}$' AS isolated`);
      if (!target.isolated) throw new Error('Preview requires an isolated disposable schema');
      await database.migrate();
    }
    await database.assertReady();
    await database.initialize(defaultState());
  }
  server.requestTimeout = Number(process.env.REQUEST_TIMEOUT_MS ?? 15_000);
  server.headersTimeout = Number(process.env.HEADERS_TIMEOUT_MS ?? 20_000);
  server.keepAliveTimeout = Number(process.env.KEEP_ALIVE_TIMEOUT_MS ?? 5_000);
  if (preview) {
    const {runBatch} = await import('./taxiWorker.mjs');
    // Only one in-flight batch per process; the worker uses revision CAS
    // across processes. No timers or taxi endpoints added to the SQLite app.
    const tick = async () => {
      try { await runBatch(database); }
      catch (error) { console.error('Preview scheduler failed',error.code ?? error.name); }
      finally { if (server.listening) setTimeout(tick,500).unref(); }
    };
    server.once('listening',tick);
  }
  server.listen(PORT, host, () => console.log(`NAIJA Life server listening on http://localhost:${server.address().port} (${database ? 'postgres' : 'json-dev'})`));
}

startServer().catch(async error => {
  console.error('NAIJA Life server failed to start:',error.code ?? error.message);
  process.exitCode = 1;
  await database?.close();
});
