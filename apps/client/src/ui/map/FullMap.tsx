import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  DEST_CATEGORIES, DISTRICTS, buildDestinations, geoToWorld, inBuiltArea, decodePlaces, type RegistryPlace, districtById, inBBox, invMercY, labelPoint, locate, mercY, searchDestinations, statesForQuery, streetRoadPts, worldToGeo,
  type DestCategory, type Destination, type FctData, type LonLat, type MapPolygon, type MappedRoads, type NationalData, type StatesDetail, type StreetData, type StreetRoad,
} from '@naija-life/shared';
import { mapData, type PlacesIndex, type StreetIndex } from '../../world/mapDataLoader';
import { nearestRoad, useDistrictMap } from '../../world/mapData';
import { useWaypoint } from '../../world/waypoint';
import { useGuidance } from '../../world/navigation';
import { localPlayerMotion } from '../../engine/playerMotion';
import { useActiveLocation } from '../../world/activeLocation';
import { CONNECTED_AREAS, isConnectedArea, playerAbuja, useAbujaNetwork, abujaNet } from '../../world/link/networkStore';
import { fctGround, fctIndex, fctIndexNow } from '../../world/wuse2/tiles/fctTiles';
import { estateGamePlaces } from '../../world/link/estatePlaces';
import { FLAGSHIP_VENUES } from '../../world/wuse2/wuse2Places';
import { estateStreetLine, estateSUToAbuja } from '../../world/link/abujaNetwork';
import { LANE_LINE, LANE_NAME, LANE_WIDTH } from '../../world/link/newDawnLane';
import { COMMUNITY_NAME, PLOT } from '../../world/community/communityPlan';
import { TOWN_ALLOWED, TOWN_CENTRE, TOWN_NAME, TOWN_STREETS } from '../../world/town/townPlan';
import { GROUNDS, estateNetworkRoads } from '../../world/streetlife/estateRoads';
import { LINK_CENTRELINE, estateToAbuja, estateYawToAbuja } from '../../world/link/abujaLink';
import { nearestEdge } from '../../world/wuse2/geo/roadGraph';
import { streetPoint } from '../../world/streetlife/layout';
import { locationName } from '../Minimap';
import { JourneyPanel } from './JourneyPanel';
import { journeyOptions } from '../../gameplay/localTransport';

/**
 * Full-screen map of Nigeria (opened from the minimap and from the phone). One Web Mercator view
 * from the whole country down to street level, drawn on a 2D canvas (no 3D, no map library), with
 * layers loaded only when the view needs them: country and states → detailed states and towns →
 * the FCT's area councils and districts → streets and places of playable areas. Data:
 * OpenStreetMap (public/geo, built by tools/geo). The player's marker is the character's in-game
 * position, converted from the game's coordinates (NL-WUSE2-TM) — never the device's location.
 */
type View = { cx: number; cy: number; ppd: number };
const NIGERIA: View = { cx: 8.68, cy: mercY(9.08), ppd: 50 };
const MIN_PPD = 30, MAX_PPD = 900_000;
const M_PER_DEG = 111_320;
/** Zoom (px per degree) from which every registry place is drawn as a dot (city level). */
const PLACE_DOTS = 4000;
const LOD = { statesDetail: 260, councils: 700, districts: 1800, places: 9000, streets: 9000, pois: 26000, streetLabels: 22000 };

/** Projected rings ([lon, mercY] pairs), computed once per feature. */
const projected = new WeakMap<object, Float64Array[]>();
function rings(f: MapPolygon): Float64Array[] {
  let r = projected.get(f);
  if (!r) {
    r = f.outer.map((ring) => { const a = new Float64Array(ring.length * 2); ring.forEach(([lon, lat], i) => { a[i * 2] = lon; a[i * 2 + 1] = mercY(lat); }); return a; });
    projected.set(f, r);
  }
  return r;
}
const projLine = new WeakMap<object, Float64Array>();
function line(obj: object, pts: LonLat[]): Float64Array {
  let a = projLine.get(obj);
  if (!a) { a = new Float64Array(pts.length * 2); pts.forEach(([lon, lat], i) => { a![i * 2] = lon; a![i * 2 + 1] = mercY(lat); }); projLine.set(obj, a); }
  return a;
}
type Box4 = [number, number, number, number];
/** Liang–Barsky: the part [t0, t1] of segment p→q inside box b (lon/lat), or null. */
function clipT(p: LonLat, q: LonLat, b: Box4): [number, number] | null {
  let t0 = 0, t1 = 1;
  const dx = q[0] - p[0], dy = q[1] - p[1];
  for (const [pp, qq] of [[-dx, p[0] - b[0]], [dx, b[2] - p[0]], [-dy, p[1] - b[1]], [dy, b[3] - p[1]]]) {
    if (pp === 0) { if (qq < 0) return null; continue; }
    const t = qq / pp;
    if (pp < 0) { if (t > t1) return null; if (t > t0) t0 = t; } else { if (t < t0) return null; if (t < t1) t1 = t; }
  }
  return t0 < t1 ? [t0, t1] : null;
}
/**
 * Wuse II Stage C.2: a road's runs inside the built sections (drivable, drawn as asphalt) and outside them (mapped in OSM
 * but not built: drawn as "mapped only"), projected ([lon, mercY] pairs), computed once per road.
 */
const runsCache = new WeakMap<object, { inside: Float64Array[]; outside: Float64Array[] }>();
function roadRuns(r: StreetRoad, boxes: Box4[]) {
  let c = runsCache.get(r);
  if (c) return c;
  c = { inside: [], outside: [] };
  const flush = (run: LonLat[], inside: boolean) => { if (run.length < 2) return; const a = new Float64Array(run.length * 2); run.forEach(([lon, lat], i) => { a[i * 2] = lon; a[i * 2 + 1] = mercY(lat); }); (inside ? c!.inside : c!.outside).push(a); };
  let run: LonLat[] = [], state: boolean | null = null;
  const at = (p: LonLat, q: LonLat, t: number): LonLat => [p[0] + t * (q[0] - p[0]), p[1] + t * (q[1] - p[1])];
  const pts = streetRoadPts(r, worldToGeo);
  for (let i = 1; i < pts.length; i++) {
    const p = pts[i - 1], q = pts[i];
    // the parts of p→q inside any box, merged
    const iv = boxes.map((b) => clipT(p, q, b)).filter((x): x is [number, number] => !!x).sort((a, b) => a[0] - b[0]);
    const merged: [number, number][] = [];
    for (const x of iv) { const m = merged[merged.length - 1]; if (m && x[0] <= m[1] + 1e-9) m[1] = Math.max(m[1], x[1]); else merged.push([x[0], x[1]]); }
    const cuts: [number, boolean][] = []; // [t, inside from t on]
    let tPrev = 0;
    for (const [a, b] of merged) { if (a > tPrev) cuts.push([tPrev, false]); cuts.push([a, true]); tPrev = b; }
    if (tPrev < 1) cuts.push([tPrev, false]);
    for (const [t, inside] of cuts) {
      const pt = at(p, q, t);
      if (state === null) { state = inside; run = [pt]; continue; }
      if (inside !== state) { run.push(pt); flush(run, state); run = [pt]; state = inside; }
      else if (t > 0) run.push(pt);
    }
    run.push(q);
  }
  if (state !== null) flush(run, state);
  runsCache.set(r, c);
  return c;
}
/** Carriageway width (m) drawn for a mapped-only road, by class (OSM has no widths here). */
const MAPPED_W: Record<string, number> = { motorway: 10, trunk: 10, primary: 9, secondary: 8, tertiary: 7, residential: 5, unclassified: 5, service: 3.5 };
const catIcon = (c: DestCategory, id = '') => (id.startsWith('pin:') ? '📍' : DEST_CATEGORIES.find((x) => x.id === c)?.icon ?? '•');
/** Map pin colour per category (the canvas draws dots; emoji are used in the lists). */
const CAT_COLOUR: Partial<Record<DestCategory, string>> = { banks: '#10b981', health: '#3b82f6', hotels: '#8b5cf6', food: '#ef4444', recreation: '#06b6d4', shopping: '#f59e0b', work: '#64748b', public: '#eab308', 'landmark-minor': '#ec4899', 'landmark-major': '#ec4899' };
const REACH_TEXT = { here: 'You can go here', playable: 'In another area', mapped: 'Not open to visit yet' } as const;
const REACH_COLOUR = { here: '#00d67d', playable: '#fbbf24', mapped: '#94a3b8' } as const;

/** A spot to go to: an area, and where in it (its world frame). */
/** `roadsOnly`: FCT ground with its OSM roads and no buildings yet (Abuja build plan stage A1, world/wuse2/tiles/fctTiles.ts). */
export interface MapGoTarget { districtId: string; x: number; z: number; roadsOnly?: boolean }
interface Props { onClose: () => void; onGoToDistrict: (id: string) => void; /** Go straight to the spot (travel there, or move within the area). */ onGoTo?: (t: MapGoTarget) => void; initialQuery?: string }

export const FullMap: React.FC<Props> = ({ onClose, onGoToDistrict, onGoTo, initialQuery = '' }) => {
  const base = useRef<HTMLCanvasElement>(null);
  const over = useRef<HTMLCanvasElement>(null);
  const wrap = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 800, h: 600 });
  const view = useRef<View>({ ...NIGERIA });
  const [viewTick, setViewTick] = useState(0); // re-render labels/LOD-dependent UI
  const [national, setNational] = useState<NationalData | null>(null);
  const [states, setStates] = useState<StatesDetail | null>(null);
  // the FCT road data (stage A1): with it, any pin in the FCT can be gone to
  const [fctReady, setFctReady] = useState(() => !!fctIndexNow());
  useEffect(() => { let live = true; void fctIndex().then((i) => { if (live && i) setFctReady(true); }); return () => { live = false; }; }, []);
  const [fct, setFct] = useState<FctData | null>(null);
  const [streetIndex, setStreetIndex] = useState<StreetIndex | null>(null);
  const [streets, setStreets] = useState<Record<string, StreetData>>({});
  const [mappedRoads, setMappedRoads] = useState<Record<string, MappedRoads>>({});
  // national places registry (OpenStreetMap): landmark index at open; a state's places when needed
  const [placesIndex, setPlacesIndex] = useState<PlacesIndex | null>(null);
  const [landmarks, setLandmarks] = useState<RegistryPlace[]>([]);
  const [statePlaces, setStatePlaces] = useState<Record<string, RegistryPlace[]>>({});
  const loadingStates = useRef(new Set<string>());
  const loadState = useCallback((iso: string) => {
    const f = placesIndex?.files.find((x) => x.iso === iso);
    if (!f || loadingStates.current.has(iso)) return;
    loadingStates.current.add(iso);
    mapData.statePlaces(f.file).then((d) => setStatePlaces((m) => ({ ...m, [iso]: decodePlaces(d) }))).catch(() => loadingStates.current.delete(iso));
  }, [placesIndex]);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState(initialQuery);
  const [category, setCategory] = useState<DestCategory | null>(null);
  const [selected, setSelected] = useState<Destination | null>(null);
  const [journey, setJourney] = useState(false);
  const loc = useActiveLocation();
  const dmap = useDistrictMap();
  const wp = useWaypoint();
  const guide = useGuidance();
  // Abuja Estate stands in Wuse II, on the ground east of Sani Abacha Way: it is drawn where it stands, with its own roads
  const geographic = isConnectedArea(loc.id);
  const inEstate = loc.id === 'abuja-estate';
  const network = useAbujaNetwork();
  useEffect(() => { void abujaNet.load().catch(() => undefined); }, []);
  // route preview for the selected destination (distance along the road, time, line on the map)
  const preview = useMemo(() => (selected && network ? journeyOptions(selected) : null), [selected, network]);
  const previewRoute = preview && (preview.walk.ok ? preview.walk.route : preview.taxi.ok ? preview.taxi.route : null);

  // --- data: national at once; the rest when the view needs it -----------------------------------
  useEffect(() => {
    let live = true;
    mapData.national().then((d) => live && setNational(d)).catch(() => live && setError("The map couldn't be loaded. Check your connection and try again."));
    mapData.streetIndex().then((d) => live && setStreetIndex(d)).catch(() => undefined);
    mapData.placesIndex().then((d) => live && setPlacesIndex(d)).catch(() => undefined);
    mapData.landmarks().then((d) => live && setLandmarks(decodePlaces(d))).catch(() => undefined);
    return () => { live = false; };
  }, []);
  const ensureLayers = useCallback(() => {
    const v = view.current;
    if (v.ppd >= LOD.statesDetail && !states) mapData.states().then(setStates).catch(() => undefined);
    if (v.ppd >= LOD.councils * 0.6 && !fct) mapData.fct().then(setFct).catch(() => undefined);
    if (v.ppd >= LOD.streets * 0.6 && streetIndex) {
      const [lon0, lat0, lon1, lat1] = viewBBox(v, size);
      for (const d of streetIndex.districts) {
        const b = d.bbox;
        if (!streets[d.districtId] && b[2] > lon0 && b[0] < lon1 && b[3] > lat0 && b[1] < lat1) mapData.streets(d.file).then((s) => setStreets((m) => ({ ...m, [d.districtId]: s }))).catch(() => undefined);
      }
    }
    // the places of the states in view, from state zoom
    if (v.ppd >= LOD.statesDetail && placesIndex && states) {
      const [lon0, lat0, lon1, lat1] = viewBBox(v, size);
      for (const s of states.states) if (s.bbox[2] > lon0 && s.bbox[0] < lon1 && s.bbox[3] > lat0 && s.bbox[1] < lat1 && s.iso) loadState(s.iso);
    }
  }, [states, fct, streetIndex, streets, size, placesIndex, loadState]);
  // the player's state at once; a search loads only the states that can hold a match (the search
  // index), and a category on its own uses the places already loaded (player's state, states in view)
  useEffect(() => { if (placesIndex) loadState('NG-FC'); }, [placesIndex, loadState]);
  useEffect(() => {
    if (!placesIndex || query.trim().length < 2) return;
    let live = true;
    mapData.placesSearch().then((idx) => { if (live) for (const iso of statesForQuery(idx, query)) loadState(iso); }).catch(() => undefined);
    return () => { live = false; };
  }, [placesIndex, query, loadState]);
  // the destination list needs the FCT and street layers even before zooming in
  useEffect(() => { if (national && !fct) mapData.fct().then(setFct).catch(() => undefined); }, [national, fct]);
  useEffect(() => {
    if (!streetIndex) return;
    for (const d of streetIndex.districts) if (!streets[d.districtId]) mapData.streets(d.file).then((s) => setStreets((m) => ({ ...m, [d.districtId]: s }))).catch(() => undefined);
  }, [streetIndex, streets]);
  // the mapped-only roads around a district with streets (Wuse II Stage C.2)
  useEffect(() => {
    for (const [id, s] of Object.entries(streets)) if (s.mapped && !mappedRoads[id]) mapData.mappedRoads(s.mapped).then((m) => setMappedRoads((o) => ({ ...o, [id]: m }))).catch(() => undefined);
  }, [streets, mappedRoads]);

  // --- player ---------------------------------------------------------------------------------
  const player = useCallback((): { lon: number; lat: number; bearing: number } | null => {
    const pa = playerAbuja();
    if (!pa) return null;
    const g = worldToGeo(pa[0], pa[1]);
    const yaw = inEstate ? estateYawToAbuja(localPlayerMotion.rotationY) : localPlayerMotion.rotationY;
    return { lon: g.lon, lat: g.lat, bearing: Math.PI - yaw };
  }, [inEstate]);
  const here = useMemo(() => {
    const p = player();
    if (!p) return null;
    return { p, at: locate(p.lon, p.lat, { states: (states ?? national)?.states, fct }) };
  }, [player, states, national, fct, viewTick]); // eslint-disable-line react-hooks/exhaustive-deps

  // --- destinations ---------------------------------------------------------------------------
  const playable = useMemo(() => DISTRICTS.filter((d) => d.status === 'playable').map((d) => d.id), []);
  const destinations = useMemo(() => {
    const regOf = (slug: string) => { const f = fct?.districts.find((x) => x.id === slug); return f ? DISTRICTS.find((d) => d.osmBoundary === f.osmId)?.id ?? null : null; };
    const dmapMarkers = dmap ? dmap.markers.map((m) => { const g = worldToGeo(m.x, m.z); return { id: m.id, name: m.label, category: m.category, districtId: dmap.districtId, x: m.x, z: m.z, lat: g.lat, lon: g.lon, detail: m.note.startsWith('Open') ? 'Open now' : 'Opening soon' }; }) : [];
    const haveIds = new Set(dmapMarkers.map((m) => m.id));
    const flagshipPlaces = FLAGSHIP_VENUES.filter((v) => !haveIds.has(v.id)).map((v) => {
      const g = worldToGeo(v.x, v.z);
      return { id: v.id, name: v.name, category: v.category, districtId: 'wuse-2', x: v.x, z: v.z, lat: g.lat, lon: g.lon, detail: v.note };
    });
    const gamePlaces = [
      ...dmapMarkers,
      ...flagshipPlaces,
      ...estateGamePlaces(),
    ];
    const places = [...landmarks, ...Object.values(statePlaces).flat()];
    return buildDestinations({ national, states, fct, streets: Object.values(streets), gamePlaces, places, playable, hereDistrict: geographic ? loc.id : null, connected: CONNECTED_AREAS, districtIdOf: regOf });
  }, [national, states, fct, streets, dmap, playable, geographic, loc.id, landmarks, statePlaces]);
  const results = useMemo(() => (query.trim() || category ? searchDestinations(destinations, query, { category, near: here?.p ?? null, limit: 40 }) : []), [destinations, query, category, here]);

  // --- view helpers ---------------------------------------------------------------------------
  const redraw = useRef(0);
  const invalidate = useCallback(() => { cancelAnimationFrame(redraw.current); redraw.current = requestAnimationFrame(() => { drawBase(); ensureLayers(); setViewTick((t) => t + 1); }); }, [ensureLayers]); // eslint-disable-line react-hooks/exhaustive-deps
  const flyTo = useCallback((lon: number, lat: number, ppd: number) => { view.current = { cx: lon, cy: mercY(lat), ppd: Math.max(MIN_PPD, Math.min(MAX_PPD, ppd)) }; invalidate(); }, [invalidate]);
  // dev/test hook: centre the map on a spot (automated QA of map pins)
  useEffect(() => { if (!import.meta.env?.DEV) return; (window as unknown as { __mapView?: unknown }).__mapView = { flyTo, worldToGeo }; }, [flyTo]);
  const zoomAt = useCallback((factor: number, sx?: number, sy?: number) => {
    const v = view.current, w = size.w, h = size.h;
    const px = sx ?? w / 2, py = sy ?? h / 2;
    const lon = v.cx + (px - w / 2) / v.ppd, my = v.cy - (py - h / 2) / v.ppd;
    const ppd = Math.max(MIN_PPD, Math.min(MAX_PPD, v.ppd * factor));
    view.current = { ppd, cx: lon - (px - w / 2) / ppd, cy: my + (py - h / 2) / ppd };
    invalidate();
  }, [size, invalidate]);
  const centreOnPlayer = useCallback(() => {
    const p = player();
    if (p) flyTo(p.lon, p.lat, 60_000);
    else flyTo(7.49, 9.06, 3_000); // no map position: show Abuja
  }, [player, flyTo]);
  // development / QA hook: move the view
  useEffect(() => {
    if (!import.meta.env?.DEV) return;
    (window as unknown as { __map?: unknown }).__map = { flyTo, zoomAt, view: () => ({ ...view.current }) };
    return () => { delete (window as unknown as { __map?: unknown }).__map; };
  }, [flyTo, zoomAt]);
  // open on the player (street level) or on Nigeria
  useEffect(() => { if (national) { const p = player(); if (p) flyTo(p.lon, p.lat, 45_000); else invalidate(); } }, [national]); // eslint-disable-line react-hooks/exhaustive-deps

  // --- size ------------------------------------------------------------------------------------
  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    setSize({ w: el.clientWidth, h: el.clientHeight });
    return () => ro.disconnect();
  }, []);
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  useEffect(() => { for (const c of [base.current, over.current]) if (c) { c.width = size.w * dpr; c.height = size.h * dpr; } invalidate(); }, [size, dpr, invalidate]);
  useEffect(() => { invalidate(); }, [national, states, fct, streets, mappedRoads, selected, invalidate, destinations]);

  // --- drawing ---------------------------------------------------------------------------------
  function drawBase() {
    const t0 = performance.now();
    drawBaseLayers();
    if (import.meta.env?.DEV) { const w = window as unknown as { __mapPerf?: { draws: number[]; ppd: number } }; const p = (w.__mapPerf ??= { draws: [], ppd: 0 }); p.draws.push(performance.now() - t0); p.ppd = view.current.ppd; }
  }
  function drawBaseLayers() {
    const c = base.current;
    if (!c) return;
    const ctx = c.getContext('2d')!;
    const v = view.current, w = size.w, h = size.h;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#0d1b24';
    ctx.fillRect(0, 0, w, h);
    if (!national) return;
    const X = (lon: number) => (lon - v.cx) * v.ppd + w / 2, Y = (my: number) => (v.cy - my) * v.ppd + h / 2;
    const vb = viewBBox(v, size);
    const visible = (b: [number, number, number, number]) => b[2] > vb[0] && b[0] < vb[2] && b[3] > vb[1] && b[1] < vb[3];
    const path = (f: MapPolygon) => { ctx.beginPath(); for (const r of rings(f)) { for (let i = 0; i < r.length; i += 2) { const x = X(r[i]), y = Y(r[i + 1]); if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y); } ctx.closePath(); } };
    const st = v.ppd >= LOD.statesDetail && states ? states.states : national.states;
    const hereState = here?.at.state?.iso;
    for (const s of st) { if (!visible(s.bbox)) continue; path(s); ctx.fillStyle = s.iso === hereState ? '#2f5a3c' : '#263a2d'; ctx.fill(); }
    ctx.lineWidth = 1; ctx.strokeStyle = 'rgba(160,200,170,0.55)';
    for (const s of st) { if (!visible(s.bbox)) continue; path(s); ctx.stroke(); }
    ctx.lineWidth = 2; ctx.strokeStyle = 'rgba(220,240,225,0.75)';
    path(national.country); ctx.stroke();
    const labels: [number, number, number, number][] = [];
    const label = (text: string, x: number, y: number, font: string, colour: string, pad = 3) => {
      ctx.font = font;
      const tw = ctx.measureText(text).width, th = 12;
      const r: [number, number, number, number] = [x - tw / 2 - pad, y - th / 2 - pad, x + tw / 2 + pad, y + th / 2 + pad];
      if (r[2] < 0 || r[0] > w || r[3] < 0 || r[1] > h || labels.some((o) => r[0] < o[2] && r[2] > o[0] && r[1] < o[3] && r[3] > o[1])) return false;
      labels.push(r);
      ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(8,14,18,0.85)'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.strokeText(text, x, y); ctx.fillStyle = colour; ctx.fillText(text, x, y);
      return true;
    };
    // FCT councils and districts
    if (fct && v.ppd >= LOD.councils) {
      ctx.setLineDash([5, 4]); ctx.lineWidth = 1.2; ctx.strokeStyle = 'rgba(190,200,240,0.6)';
      for (const cn of fct.councils) { if (visible(cn.bbox)) { path(cn); ctx.stroke(); } }
      ctx.setLineDash([]);
    }
    if (fct && v.ppd >= LOD.districts) {
      for (const d of fct.districts) {
        if (!visible(d.bbox)) continue;
        const reg = DISTRICTS.find((x) => x.osmBoundary === d.osmId);
        path(d);
        ctx.fillStyle = reg?.status === 'playable' ? 'rgba(0,180,100,0.18)' : 'rgba(255,255,255,0.04)';
        ctx.fill();
        ctx.lineWidth = d.id === here?.at.district?.id ? 2.5 : 1.2; ctx.strokeStyle = reg?.status === 'playable' ? 'rgba(0,214,125,0.9)' : 'rgba(200,220,205,0.6)';
        ctx.stroke();
      }
    }
    // streets of playable areas
    if (v.ppd >= LOD.streets) {
      const pxPerM = v.ppd / (M_PER_DEG * Math.cos((invMercY(v.cy) * Math.PI) / 180));
      const poly = (a: Float64Array) => { ctx.beginPath(); for (let i = 0; i < a.length; i += 2) { const x = X(a[i]), y = Y(a[i + 1]); if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y); } };
      for (const [id, s] of Object.entries(streets)) {
        if (!visible(s.bbox)) continue;
        const boxes = (s.sections ?? [s.playable]) as Box4[];
        ctx.lineCap = 'round'; ctx.lineJoin = 'round';
        // Wuse II Stage C.2: roads mapped in OSM but not built (around the district, and the parts of built roads that run
        // on beyond the built sections) are drawn thin, pale and dashed: "mapped only", not drivable
        ctx.setLineDash([5, 4]); ctx.strokeStyle = 'rgba(148,163,184,0.55)';
        for (const r of mappedRoads[id]?.roads ?? []) { ctx.lineWidth = Math.max(1, (MAPPED_W[r.highway.replace('_link', '')] ?? 5) * 0.6 * pxPerM); poly(line(r, r.pts)); ctx.stroke(); }
        for (const r of s.roads) { ctx.lineWidth = Math.max(1, r.width * 0.6 * pxPerM); for (const a of roadRuns(r, boxes).outside) { poly(a); ctx.stroke(); } }
        ctx.setLineDash([]);
        // the drivable roads: inside the built sections
        for (const pass of [0, 1]) {
          ctx.strokeStyle = pass ? '#4a5058' : '#a8957a';
          for (const r of s.roads) {
            ctx.lineWidth = Math.max(pass ? 1.5 : 3, (r.width + (pass ? 0 : 5)) * pxPerM);
            for (const a of roadRuns(r, boxes).inside) { poly(a); ctx.stroke(); }
          }
        }
        // footpaths, steps and pedestrian ways (real OSM ways, WLD-24): thin, light and dashed; walked, never driven
        ctx.setLineDash([3, 3]); ctx.strokeStyle = 'rgba(241,236,222,0.85)';
        for (const f of s.footpaths ?? []) { ctx.lineWidth = Math.max(1, Math.min(2.5, (f.width || 2) * pxPerM)); poly(line(f, streetRoadPts(f, worldToGeo))); ctx.stroke(); }
        ctx.setLineDash([]);
        // the built sections (Wuse II Stage C.1: the window and every expansion tile), dashed
        ctx.setLineDash([6, 4]); ctx.lineWidth = 1.5; ctx.strokeStyle = 'rgba(0,214,125,0.85)';
        for (const b of s.sections ?? [s.playable]) { const x0 = X(b[0]), x1 = X(b[2]), y0 = Y(mercY(b[3])), y1 = Y(mercY(b[1])); ctx.strokeRect(x0, y0, x1 - x0, y1 - y0); }
        ctx.setLineDash([]);
      }
    }
    // the game's own ground on the real map: Abuja Estate with its roads, where it stands, and New Dawn Community with its lane
    if (v.ppd >= LOD.districts * 0.7) {
      const pts = (ll: LonLat[]) => { ctx.beginPath(); ll.forEach(([lon, lat], i) => { const x = X(lon), y = Y(mercY(lat)); if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y); }); };
      const own = ownGround();
      const pxPerM = v.ppd / (M_PER_DEG * Math.cos((invMercY(v.cy) * Math.PI) / 180));
      ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      pts(own.estate.outline); ctx.closePath(); ctx.fillStyle = 'rgba(85,117,54,0.6)'; ctx.fill(); ctx.lineWidth = 1.2; ctx.strokeStyle = 'rgba(214,200,160,0.8)'; ctx.stroke();
      for (const pass of [0, 1]) for (const r of own.estate.roads) { pts(r.line); ctx.lineWidth = Math.max(pass ? 1.4 : 2.4, (r.width + (pass ? 0 : 4)) * pxPerM); ctx.strokeStyle = pass ? '#4a5058' : '#a8957a'; ctx.stroke(); }
      label('Abuja Estate', X(own.estate.centre[0]), Y(mercY(own.estate.centre[1])), '700 12px system-ui', '#fde68a');
      if (v.ppd >= LOD.streetLabels) for (const r of own.estate.roads) if (r.name) { const m = r.line[Math.floor(r.line.length / 2)]; label(r.name, X(m[0]), Y(mercY(m[1])), '600 10px system-ui', '#e7f5ea', 2); }
      // the town at Adzope Crescent
      if (own.town) {
        for (const pass of [0, 1]) for (const r of own.town.roads) { pts(r.line); ctx.lineWidth = Math.max(pass ? 1.4 : 2.4, (r.width + (pass ? 0 : 3)) * pxPerM); ctx.strokeStyle = pass ? '#8a6a4c' : '#c9a37c'; ctx.stroke(); }
        if (v.ppd >= LOD.streets) label(TOWN_NAME, X(own.town.centre[0]), Y(mercY(own.town.centre[1])), '700 12px system-ui', '#fde68a', 2);
      }
      // H03: New Dawn Community's plot and its access lane (H02), fictional
      pts(own.community); ctx.closePath(); ctx.fillStyle = 'rgba(245,166,35,0.16)'; ctx.fill(); ctx.setLineDash([5, 5]); ctx.lineWidth = 1.2; ctx.strokeStyle = 'rgba(245,166,35,0.95)'; ctx.stroke(); ctx.setLineDash([]);
      if (v.ppd >= LOD.streets) label(`${COMMUNITY_NAME} (fictional)`, X((own.community[0][0] + own.community[2][0]) / 2), Y(mercY((own.community[0][1] + own.community[2][1]) / 2)), '700 12px system-ui', '#fbbf24', 2);
      pts(own.lane);
      ctx.lineWidth = Math.max(2, (LANE_WIDTH + 5) * pxPerM); ctx.strokeStyle = '#a8957a'; ctx.stroke();
      ctx.lineWidth = Math.max(1.4, LANE_WIDTH * pxPerM); ctx.strokeStyle = '#4a5058'; ctx.stroke();
      ctx.setLineDash([5, 5]); ctx.lineWidth = 1.2; ctx.strokeStyle = 'rgba(245,166,35,0.95)'; ctx.stroke(); ctx.setLineDash([]);
      if (v.ppd >= LOD.streets) label(`${LANE_NAME} (fictional)`, X(own.lane[1][0]), Y(mercY(own.lane[1][1])) + 14, '600 11px system-ui', '#fcd34d', 2);
    }
    if (fct && v.ppd >= LOD.districts * 1.3) for (const d of fct.districts) { if (!visible(d.bbox)) continue; const [lon, lat] = labelPoint(d); label(d.name, X(lon), Y(mercY(lat)), '700 12px system-ui', '#e7f5ea'); }
    if (v.ppd >= LOD.streetLabels) {
      // street names along the road, at the middle of each named way, kept upright; one per name nearby
      ctx.font = '600 11px system-ui';
      const placed: { name: string; x: number; y: number }[] = [];
      for (const s of Object.values(streets)) for (const r of s.roads) {
        if (!r.name) continue;
        const a = line(r, streetRoadPts(r, worldToGeo));
        let total = 0;
        for (let i = 2; i < a.length; i += 2) total += Math.hypot(a[i] - a[i - 2], a[i + 1] - a[i - 1]) * v.ppd;
        const tw = ctx.measureText(r.name).width;
        if (total < tw + 16) continue;
        let t = total / 2, i = 2;
        for (; i < a.length - 2; i += 2) { const l = Math.hypot(a[i] - a[i - 2], a[i + 1] - a[i - 1]) * v.ppd; if (t <= l) break; t -= l; }
        const x0 = X(a[i - 2]), y0 = Y(a[i - 1]), x1 = X(a[i]), y1 = Y(a[i + 1]);
        const L = Math.hypot(x1 - x0, y1 - y0) || 1, mx = x0 + ((x1 - x0) * Math.min(t, L)) / L, my = y0 + ((y1 - y0) * Math.min(t, L)) / L;
        if (placed.some((p) => p.name === r.name && Math.hypot(p.x - mx, p.y - my) < 220)) continue;
        let ang = Math.atan2(y1 - y0, x1 - x0);
        if (ang > Math.PI / 2) ang -= Math.PI; else if (ang < -Math.PI / 2) ang += Math.PI;
        const bw = Math.abs(Math.cos(ang)) * tw + Math.abs(Math.sin(ang)) * 12, bh = Math.abs(Math.sin(ang)) * tw + Math.abs(Math.cos(ang)) * 12;
        const box: [number, number, number, number] = [mx - bw / 2, my - bh / 2, mx + bw / 2, my + bh / 2];
        if (box[2] < 0 || box[0] > w || box[3] < 0 || box[1] > h || labels.some((o) => box[0] < o[2] && box[2] > o[0] && box[1] < o[3] && box[3] > o[1])) continue;
        labels.push(box);
        placed.push({ name: r.name, x: mx, y: my });
        ctx.save(); ctx.translate(mx, my); ctx.rotate(ang);
        ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(8,14,18,0.85)'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.strokeText(r.name, 0, 0); ctx.fillStyle = '#ffffff'; ctx.fillText(r.name, 0, 0);
        ctx.restore();
      }
    }
    if (v.ppd < LOD.councils * 2) for (const s of st) { if (!visible(s.bbox)) continue; const [lon, lat] = labelPoint(s); label(s.name === 'Federal Capital Territory' ? 'FCT' : s.name, X(lon), Y(mercY(lat)), '700 12px system-ui', '#cfe3d3'); }
    if (fct && v.ppd >= LOD.councils && v.ppd < LOD.districts * 1.3) for (const cn of fct.councils) { if (!visible(cn.bbox)) continue; const [lon, lat] = labelPoint(cn); label(cn.name, X(lon), Y(mercY(lat)), 'italic 600 11px system-ui', '#c7cff5'); }
    const dot = (lon: number, lat: number, r: number, colour: string) => { ctx.beginPath(); ctx.arc(X(lon), Y(mercY(lat)), r, 0, Math.PI * 2); ctx.fillStyle = colour; ctx.fill(); ctx.lineWidth = 1; ctx.strokeStyle = '#0b1118'; ctx.stroke(); };
    if (v.ppd < LOD.streets) {
      for (const c of national.cities) { if (!inBBox(vb, c.lon, c.lat)) continue; dot(c.lon, c.lat, 3, '#f8fafc'); if (v.ppd > 90) label(c.name, X(c.lon), Y(mercY(c.lat)) - 11, '600 11px system-ui', '#f8fafc', 1); }
      if (states && v.ppd > 800) for (const t of states.towns) { if (!inBBox(vb, t.lon, t.lat)) continue; dot(t.lon, t.lat, 2.2, '#d6dde4'); label(t.name, X(t.lon), Y(mercY(t.lat)) - 10, '500 10px system-ui', '#d6dde4', 1); }
    }
    if (fct && v.ppd >= LOD.places && v.ppd < LOD.pois * 2) for (const p of fct.places) { if (inBBox(vb, p.lon, p.lat)) label(p.name, X(p.lon), Y(mercY(p.lat)), 'italic 500 10px system-ui', '#b8c4cc', 1); }
    // registry places: landmarks from state zoom (amber diamonds), everything from city zoom (dots)
    if (v.ppd >= LOD.statesDetail * 0.6) {
      let n = 0;
      for (const d of destinations) {
        if (!d.id.startsWith('place-osm:')) continue;
        const isLm = d.category.startsWith('landmark') || d.category === 'transport';
        if (!isLm && v.ppd < PLACE_DOTS) continue;
        if (!inBBox(vb, d.lon, d.lat)) continue;
        if (++n > 2500) break; // dense views: enough to read; zoom in for the rest
        const x = X(d.lon), y = Y(mercY(d.lat));
        if (isLm) {
          const r = d.category === 'landmark-major' ? 5 : 3.6;
          ctx.beginPath(); ctx.moveTo(x, y - r); ctx.lineTo(x + r, y); ctx.lineTo(x, y + r); ctx.lineTo(x - r, y); ctx.closePath();
          ctx.fillStyle = d.id === selected?.id ? '#ffffff' : '#f5a623'; ctx.fill(); ctx.lineWidth = 1; ctx.strokeStyle = '#0b1118'; ctx.stroke();
          if (v.ppd > (d.category === 'landmark-major' ? 400 : 6000)) label(d.name, x, y - 11, '600 10px system-ui', '#fde68a', 1);
        } else {
          ctx.beginPath(); ctx.arc(x, y, v.ppd > LOD.pois ? 5 : 2.8, 0, Math.PI * 2); ctx.fillStyle = CAT_COLOUR[d.category] ?? '#9ca3af'; ctx.fill();
          if (v.ppd > LOD.pois) { ctx.lineWidth = 1.5; ctx.strokeStyle = d.id === selected?.id ? '#ffffff' : 'rgba(8,14,18,0.9)'; ctx.stroke(); }
          if (v.ppd > LOD.pois * 1.6) label(d.name, x, y + 14, '600 10px system-ui', '#f1f5f9', 1);
        }
      }
    }
    if (v.ppd >= LOD.pois) {
      for (const d of destinations) {
        if (!d.id.startsWith('poi:') && !d.id.startsWith('game:')) continue;
        if (!inBBox(vb, d.lon, d.lat)) continue;
        const x = X(d.lon), y = Y(mercY(d.lat));
        ctx.beginPath(); ctx.arc(x, y, 6.5, 0, Math.PI * 2); ctx.fillStyle = CAT_COLOUR[d.category] ?? '#9ca3af'; ctx.fill();
        ctx.lineWidth = 2; ctx.strokeStyle = d.id === selected?.id ? '#ffffff' : 'rgba(8,14,18,0.9)'; ctx.stroke();
        if (v.ppd > LOD.pois * 1.6) label(d.name, x, y + 16, '600 10px system-ui', '#f1f5f9', 1);
      }
    }
  }

  // overlay: player, route, marker, selection (every frame; cheap)
  useEffect(() => {
    let raf = 0;
    const tick = () => {
      const c = over.current;
      if (c) {
        const ctx = c.getContext('2d')!;
        const v = view.current, w = size.w, h = size.h;
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, w, h);
        const X = (lon: number) => (lon - v.cx) * v.ppd + w / 2, Y = (lat: number) => (v.cy - mercY(lat)) * v.ppd + h / 2;
        if (guide && (inEstate || (dmap && guide.districtId === dmap.districtId) || isConnectedArea(guide.districtId))) {
          ctx.beginPath();
          guide.points.forEach(([x, z], i) => { const g = worldToGeo(x, z); if (i) ctx.lineTo(X(g.lon), Y(g.lat)); else ctx.moveTo(X(g.lon), Y(g.lat)); });
          ctx.lineWidth = 5; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.strokeStyle = 'rgba(59,130,246,0.92)'; ctx.stroke();
        }
        if (wp) {
          const g = worldToGeo(wp.x, wp.z), x = X(g.lon), y = Y(g.lat);
          ctx.beginPath(); ctx.moveTo(x, y); ctx.bezierCurveTo(x - 9, y - 12, x - 9, y - 22, x, y - 22); ctx.bezierCurveTo(x + 9, y - 22, x + 9, y - 12, x, y);
          ctx.fillStyle = '#ef4444'; ctx.fill(); ctx.lineWidth = 1.5; ctx.strokeStyle = '#fff'; ctx.stroke();
        }
        if (selected) { const x = X(selected.lon), y = Y(selected.lat); ctx.beginPath(); ctx.arc(x, y, 14, 0, Math.PI * 2); ctx.lineWidth = 3; ctx.strokeStyle = '#00d67d'; ctx.stroke(); }
        const pr = previewRoute;
        if (pr && !guide) {
          ctx.beginPath();
          pr.points.forEach(([x, z], i) => { const g = worldToGeo(x, z); if (i) ctx.lineTo(X(g.lon), Y(g.lat)); else ctx.moveTo(X(g.lon), Y(g.lat)); });
          ctx.setLineDash([8, 6]); ctx.lineWidth = 4; ctx.lineCap = 'round'; ctx.strokeStyle = 'rgba(59,130,246,0.85)'; ctx.stroke(); ctx.setLineDash([]);
        }
        const p = player();
        if (p) {
          const x = X(p.lon), y = Y(p.lat), t = performance.now() / 1000;
          ctx.beginPath(); ctx.arc(x, y, 12 + 4 * Math.sin(t * 3), 0, Math.PI * 2); ctx.fillStyle = 'rgba(0,214,125,0.22)'; ctx.fill();
          ctx.save(); ctx.translate(x, y); ctx.rotate(p.bearing);
          ctx.beginPath(); ctx.moveTo(0, -10); ctx.lineTo(7, 7); ctx.lineTo(0, 3.5); ctx.lineTo(-7, 7); ctx.closePath();
          ctx.fillStyle = '#ffffff'; ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = '#00a862'; ctx.stroke(); ctx.restore();
        }
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [size, dpr, player, guide, wp, selected, dmap, preview, previewRoute, inEstate]);

  // --- input: drag, wheel, pinch, tap ---------------------------------------------------------
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const gesture = useRef<{ moved: boolean; pinch: number | null }>({ moved: false, pinch: null });
  const local = (e: React.PointerEvent | React.WheelEvent | PointerEvent) => { const r = wrap.current!.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  const onPointerDown = (e: React.PointerEvent) => { (e.target as Element).setPointerCapture?.(e.pointerId); pointers.current.set(e.pointerId, local(e)); gesture.current = { moved: false, pinch: null }; };
  const onPointerMove = (e: React.PointerEvent) => {
    const prev = pointers.current.get(e.pointerId);
    if (!prev) return;
    const p = local(e);
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.entries()].map(([id, q]) => (id === e.pointerId ? p : q));
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      if (gesture.current.pinch) zoomAt(d / gesture.current.pinch, (a.x + b.x) / 2, (a.y + b.y) / 2);
      gesture.current.pinch = d; gesture.current.moved = true;
    } else {
      const dx = p.x - prev.x, dy = p.y - prev.y;
      if (Math.abs(dx) + Math.abs(dy) > 2) gesture.current.moved = true;
      view.current = { ...view.current, cx: view.current.cx - dx / view.current.ppd, cy: view.current.cy + dy / view.current.ppd };
      invalidate();
    }
    pointers.current.set(e.pointerId, p);
  };
  const onPointerUp = (e: React.PointerEvent) => {
    const p = local(e);
    pointers.current.delete(e.pointerId);
    if (pointers.current.size === 0 && !gesture.current.moved) pick(p.x, p.y);
    if (pointers.current.size < 2) gesture.current.pinch = null;
  };
  const onWheel = (e: React.WheelEvent) => { const p = local(e); zoomAt(e.deltaY < 0 ? 1.25 : 0.8, p.x, p.y); };
  /**
   * A dropped pin. On built ground it can be gone to, put on the nearest road (never inside a building); elsewhere it
   * only names where it is (map coverage is not playable 3D).
   */
  function pinAt(lon: number, lat: number): Destination {
    const at = locate(lon, lat, { states: states?.states ?? national?.states, fct });
    const area = at.district ? `${at.district.name}, Abuja` : at.council ? `${at.council.name}, FCT` : at.state?.name ?? '';
    const built = Object.values(streets).find((st) => inBuiltArea(st, lon, lat)) ?? null;
    let target: MapGoTarget | null = null;
    let reach: Destination['reach'] = 'mapped';
    if (built && playable.includes(built.districtId)) {
      const w = geoToWorld({ lat, lon });
      const road = network ? nearestEdge(network.graph, w.x, w.z, 120) : null;
      let x = w.x, z = w.z;
      if (road) {
        // the closest point of that road's centreline
        const pts = road.edge.points;
        let bd = Infinity;
        for (let i = 1; i < pts.length; i++) {
          const a = pts[i - 1], b = pts[i], dx = b[0] - a[0], dz = b[1] - a[1], L2 = dx * dx + dz * dz || 1;
          const u = Math.max(0, Math.min(1, ((w.x - a[0]) * dx + (w.z - a[1]) * dz) / L2));
          const px = a[0] + dx * u, pz = a[1] + dz * u, d = Math.hypot(px - w.x, pz - w.z);
          if (d < bd) { bd = d; x = px; z = pz; }
        }
      }
      target = { districtId: built.districtId, x, z };
      const linkedHere = isConnectedArea(loc.id) && isConnectedArea(built.districtId);
      reach = geographic && (loc.id === built.districtId || linkedHere) ? 'here' : 'playable';
    } else if (fctReady && playable.includes('wuse-2')) {
      // Stage A1: FCT ground outside the built sections: its real roads and terrain are made when the player arrives
      const w = geoToWorld({ lat, lon });
      if (fctGround(w.x, w.z)) { target = { districtId: 'wuse-2', x: w.x, z: w.z, roadsOnly: true }; reach = 'playable'; }
    }
    const roadName = target && network ? nearestEdge(network.graph, target.x, target.z, 25)?.edge.name ?? null : null;
    return {
      id: `pin:${lat.toFixed(6)},${lon.toFixed(6)}`, name: roadName ? `Pin on ${roadName}` : 'Dropped pin', category: 'other', lat, lon, area,
      reach, target, detail: `${lat.toFixed(5)}°N, ${lon.toFixed(5)}°E`,
    };
  }
  function pick(sx: number, sy: number) {
    const v = view.current;
    const lon = v.cx + (sx - size.w / 2) / v.ppd, lat = invMercY(v.cy - (sy - size.h / 2) / v.ppd);
    const X = (lo: number) => (lo - v.cx) * v.ppd + size.w / 2, Y = (la: number) => (v.cy - mercY(la)) * v.ppd + size.h / 2;
    let best: Destination | null = null, bd = 16;
    for (const d of destinations) {
      if (d.category === 'district') continue;
      if ((d.id.startsWith('poi:') || d.id.startsWith('game:')) && v.ppd < LOD.pois) continue;
      if (d.id.startsWith('place-osm:') && v.ppd < (d.category.startsWith('landmark') || d.category === 'transport' ? LOD.statesDetail * 0.6 : PLACE_DOTS)) continue;
      if (d.category === 'neighbourhood' && v.ppd < LOD.places) continue;
      if (d.category === 'city' && d.detail === 'Town' && v.ppd < 800) continue;
      const dd = Math.hypot(X(d.lon) - sx, Y(d.lat) - sy);
      if (dd < bd) { bd = dd; best = d; }
    }
    // nothing there: a pin on the very spot (owner, 22 Dec 2026: "when I click every location it will locate me the place")
    if (!best && v.ppd >= LOD.districts) best = pinAt(lon, lat);
    else if (!best && fct && v.ppd >= LOD.districts * 0.5) {
      const at = locate(lon, lat, { fct });
      if (at.district) best = destinations.find((d) => d.id === `district:${at.district!.id}`) ?? null;
    }
    setSelected(best);
    setJourney(false);
  }

  // keyboard: Esc closes, +/- zoom
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.tagName === 'INPUT') { if (e.key === 'Escape') (e.target as HTMLInputElement).blur(); return; }
      if (e.key === 'Escape') { e.stopPropagation(); onClose(); }
      else if (e.key === '+' || e.key === '=') zoomAt(1.5);
      else if (e.key === '-') zoomAt(1 / 1.5);
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onClose, zoomAt]);

  const choose = (d: Destination) => {
    setSelected(d); setJourney(false); setQuery(''); setCategory(null);
    // a place with street data around it opens at street zoom; elsewhere (no streets are mapped
    // there) at city zoom, where its marker, nearby landmarks and towns give it context
    const streetsHere = !!streetIndex?.districts.some((s) => inBBox(s.bbox, d.lon, d.lat));
    const ppd = d.category === 'city' ? 2500 : d.category === 'district' ? 9000 : d.category === 'neighbourhood' ? 20000 : streetsHere ? 70000 : 6000;
    flyTo(d.lon, d.lat, ppd);
  };

  // where am I (by zoom: state → district → road)
  const ppd = view.current.ppd;
  const pa = playerAbuja();
  const road = inEstate
    ? locationName(localPlayerMotion.position.x, localPlayerMotion.position.z)
    : pa && network ? nearestEdge(network.graph, pa[0], pa[1], 25)?.edge.name ?? null : geographic && dmap ? nearestRoad(dmap, localPlayerMotion.position.x, localPlayerMotion.position.z)?.road.name ?? null : null;
  const whereText = !geographic
    ? 'Nigeria'
    : inEstate
      ? ppd < LOD.councils ? 'Federal Capital Territory' : ppd < LOD.streets ? 'Abuja Estate, Wuse II' : `${road} · Abuja Estate, Wuse II`
      : ppd < LOD.councils
      ? here?.at.state?.name ?? 'Nigeria'
      : ppd < LOD.streets
        ? `${here?.at.district?.name ?? here?.at.council?.name ?? 'Abuja'}, Abuja`
        : `${road ?? 'Off-road'} · ${here?.at.district?.name ?? ''}`;
  void viewTick;

  const btn: React.CSSProperties = { minWidth: 44, minHeight: 44, borderRadius: 12, border: '1px solid rgba(255,255,255,0.14)', background: 'rgba(9,13,18,0.88)', color: '#fff', fontWeight: 800, fontSize: 18, cursor: 'pointer' };
  return (
    <div className="ui-interactive" role="dialog" aria-modal="true" aria-label="Map" data-testid="full-map"
      style={{ position: 'fixed', inset: 0, zIndex: 80, background: '#0d1b24', display: 'flex', flexDirection: 'column', touchAction: 'none' }}>
      {/* top bar: close, search, where am I */}
      <div style={{ position: 'absolute', top: 'calc(8px + env(safe-area-inset-top))', left: 8, right: 8, zIndex: 3, display: 'flex', gap: 8, alignItems: 'center' }}>
        <button type="button" aria-label="Close map" onClick={onClose} style={btn}>✕</button>
        <input type="search" value={query} onChange={(e) => { setQuery(e.target.value); setSelected(null); }} placeholder="Search places, streets, cities…" aria-label="Search the map" data-testid="map-search"
          style={{ flex: 1, minWidth: 0, minHeight: 44, borderRadius: 12, border: '1px solid rgba(255,255,255,0.16)', background: 'rgba(9,13,18,0.9)', color: '#fff', padding: '0 14px', fontSize: 15 }} />
      </div>
      <div style={{ position: 'absolute', top: 'calc(60px + env(safe-area-inset-top))', left: 8, right: 8, zIndex: 3, display: 'flex', gap: 6, overflowX: 'auto', scrollbarWidth: 'none' }} data-testid="map-categories">
        {DEST_CATEGORIES.filter((c) => c.id !== 'other').map((c) => (
          <button key={c.id} type="button" aria-pressed={category === c.id} onClick={() => { setCategory(category === c.id ? null : c.id); setSelected(null); }}
            style={{ flex: '0 0 auto', minHeight: 36, padding: '0 12px', borderRadius: 18, border: `1px solid ${category === c.id ? '#00d67d' : 'rgba(255,255,255,0.14)'}`, background: category === c.id ? 'rgba(0,214,125,0.22)' : 'rgba(9,13,18,0.85)', color: '#e5e7eb', fontSize: 13, fontWeight: 600, cursor: 'pointer', whiteSpace: 'nowrap' }}>
            {c.icon} {c.label}
          </button>
        ))}
      </div>
      <div style={{ position: 'absolute', top: 'calc(104px + env(safe-area-inset-top))', left: 8, zIndex: 2, maxWidth: 'calc(100% - 80px)', padding: '6px 10px', borderRadius: 10, background: 'rgba(9,13,18,0.85)', color: '#e5e7eb', fontSize: 13, fontWeight: 600 }} data-testid="map-where">
        📍 {whereText}
      </div>

      {/* the map */}
      <div ref={wrap} style={{ position: 'relative', flex: 1, cursor: 'grab' }} onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp} onWheel={onWheel} onDoubleClick={(e) => { const p = local(e as unknown as React.PointerEvent); zoomAt(2, p.x, p.y); }}>
        <canvas ref={base} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }} />
        <canvas ref={over} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'none' }} data-testid="map-canvas" />
        {!national && !error && <div style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', color: '#cbd5e1' }}>Loading map…</div>}
        {error && <div role="alert" style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', color: '#fca5a5', padding: 20, textAlign: 'center' }}>{error}</div>}
      </div>

      {/* zoom and location controls */}
      <div style={{ position: 'absolute', right: 10, top: 'calc(150px + env(safe-area-inset-top))', zIndex: 2, display: 'flex', flexDirection: 'column', gap: 8 }}>
        <button type="button" aria-label="Zoom in" style={btn} onClick={() => zoomAt(2)}>+</button>
        <button type="button" aria-label="Zoom out" style={btn} onClick={() => zoomAt(0.5)}>−</button>
        <button type="button" aria-label="Show my location" title="My location" style={{ ...btn, fontSize: 16 }} onClick={centreOnPlayer} data-testid="map-locate">◎</button>
        <button type="button" aria-label="Show all of Nigeria" title="Nigeria" style={{ ...btn, fontSize: 12 }} onClick={() => flyTo(NIGERIA.cx, invMercY(NIGERIA.cy), NIGERIA.ppd)} data-testid="map-nigeria">NG</button>
      </div>
      <div style={{ position: 'absolute', right: 8, bottom: 'calc(6px + env(safe-area-inset-bottom))', zIndex: 2, fontSize: 10, color: 'rgba(226,232,240,0.75)' }}>© OpenStreetMap contributors</div>
      {/* road legend at street zoom (Wuse II Stage C.2): built and drivable vs mapped only */}
      {geographic && ppd >= LOD.streets && Object.keys(streets).length > 0 && !selected && !(query.trim() || category) && (
        <div data-testid="map-road-legend" aria-label="Road legend"
          style={{ position: 'absolute', left: 8, bottom: 'calc(24px + env(safe-area-inset-bottom))', zIndex: 2, padding: '6px 9px', borderRadius: 10, background: 'rgba(9,13,18,0.88)', color: '#e5e7eb', fontSize: 11, fontWeight: 600, lineHeight: 1.5, pointerEvents: 'none' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}><span style={{ width: 22, height: 6, borderRadius: 3, background: '#4a5058', boxShadow: '0 0 0 2px #a8957a' }} />Drivable road</div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}><span style={{ width: 22, height: 0, borderTop: '2px dashed rgba(148,163,184,0.85)' }} />Mapped only · not built yet</div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}><span style={{ width: 22, height: 0, borderTop: '2px dotted rgba(241,236,222,0.9)' }} />Footpath</div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}><span style={{ width: 20, height: 9, border: '1.5px dashed rgba(0,214,125,0.85)', borderRadius: 2 }} />Built area</div>
        </div>
      )}
      {/* search results */}
      {(query.trim() || category) && !selected && (
        <div data-testid="map-results" style={{ position: 'absolute', zIndex: 4, left: 8, right: 8, top: 'calc(104px + env(safe-area-inset-top))', maxWidth: 460, maxHeight: '55%', overflowY: 'auto', borderRadius: 14, background: 'rgba(9,13,18,0.96)', border: '1px solid rgba(255,255,255,0.1)' }}>
          {!results.length && <div style={{ padding: 14, color: '#94a3b8', fontSize: 14 }}>{category && !query.trim() ? `No ${DEST_CATEGORIES.find((c) => c.id === category)?.label.toLowerCase()} have been added to the map yet.` : 'No places found.'}</div>}
          {results.length > 0 && <div style={{ padding: '6px 12px', fontSize: 11, color: '#94a3b8', borderBottom: '1px solid rgba(255,255,255,0.06)' }}>Places mapped in OpenStreetMap{placesIndex ? ` · ${placesIndex.total.toLocaleString()} across Nigeria` : ''}. Not every place is mapped yet.</div>}
          {results.map((d) => (
            <button key={d.id} type="button" onClick={() => choose(d)} style={{ display: 'flex', width: '100%', gap: 10, alignItems: 'center', textAlign: 'left', minHeight: 52, padding: '6px 12px', background: 'none', border: 'none', borderBottom: '1px solid rgba(255,255,255,0.06)', color: '#fff', cursor: 'pointer' }}>
              <span style={{ fontSize: 18, width: 24, textAlign: 'center' }}>{catIcon(d.category)}</span>
              <span style={{ flex: 1, minWidth: 0 }}>
                <span style={{ display: 'block', fontWeight: 700, fontSize: 14, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{d.name}</span>
                <span style={{ display: 'block', fontSize: 12, color: '#94a3b8' }}>{d.detail}{d.area ? ` · ${d.area}` : ''}</span>
              </span>
              <span style={{ fontSize: 11, fontWeight: 700, color: REACH_COLOUR[d.reach], whiteSpace: 'nowrap' }}>{d.reach === 'here' ? 'Go' : d.reach === 'playable' ? 'Elsewhere' : 'Map only'}</span>
            </button>
          ))}
        </div>
      )}

      {/* selected destination */}
      {selected && (
        <div data-testid="map-destination" style={{ position: 'absolute', zIndex: 4, left: 8, right: 8, bottom: 'calc(22px + env(safe-area-inset-bottom))', maxWidth: 460, maxHeight: '58%', overflowY: 'auto', borderRadius: 16, padding: 14, background: 'rgba(9,13,18,0.97)', border: '1px solid rgba(255,255,255,0.12)', color: '#fff' }}>
          <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10 }}>
            <span style={{ fontSize: 24 }}>{catIcon(selected.category, selected.id)}</span>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontWeight: 800, fontSize: 17 }}>{selected.name}</div>
              <div style={{ fontSize: 13, color: '#cbd5e1' }}>{selected.detail}{selected.area ? ` · ${selected.area}` : ''}</div>
              <div style={{ fontSize: 12, fontWeight: 700, color: REACH_COLOUR[selected.reach], marginTop: 2 }}>{REACH_TEXT[selected.reach]}</div>
              {preview && (preview.walk.ok || preview.taxi.ok) && <div style={{ fontSize: 12, color: '#e5e7eb', marginTop: 2 }} data-testid="map-route-summary">{(() => { const r = preview.walk.ok ? preview.walk.route : (preview.taxi as { route: { length: number } }).route; const m = r.length; return `${m < 1000 ? `${Math.round(m / 10) * 10} m` : `${(m / 1000).toFixed(1)} km`} by road${preview.walk.ok ? ` · ${preview.walk.minutes} min on foot` : ''}${preview.taxi.ok ? ` · ${preview.taxi.minutes} min by taxi` : ''}`; })()}</div>}
              {selected.hours && <div style={{ fontSize: 11, color: '#94a3b8', marginTop: 2 }}>Opening hours (OpenStreetMap): {selected.hours}</div>}
            </div>
            <button type="button" aria-label="Close" onClick={() => { setSelected(null); setJourney(false); }} style={{ ...btn, minWidth: 40, minHeight: 40, fontSize: 14 }}>✕</button>
          </div>
          {selected.reach === 'here' && selected.target && !journey && (
            <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
              <button type="button" className="btn-primary" style={{ flex: 1, minHeight: 46 }} onClick={() => setJourney(true)} data-testid="map-directions">Directions</button>
              {onGoTo && <button type="button" className="btn-secondary" style={{ flex: 1, minHeight: 46 }} onClick={() => onGoTo(selected.target!)} data-testid="map-go-here">Go there now</button>}
            </div>
          )}
          {selected.reach === 'here' && selected.category === 'district' && <div style={{ fontSize: 13, color: '#cbd5e1', marginTop: 8 }}>You're in {selected.name}. Search for a place here to get directions.</div>}
          {selected.reach === 'playable' && selected.target && (
            <>
              <div style={{ fontSize: 13, color: '#cbd5e1', marginTop: 8 }}>{selected.target.roadsOnly ? 'Roads only: its real streets are here, its buildings are not built yet.' : <>This place is in {districtById(selected.target.districtId)?.displayName}.{onGoTo ? '' : ' Go there first, then get directions.'}</>}</div>
              <button type="button" className="btn-primary" style={{ marginTop: 10, width: '100%', minHeight: 46 }} data-testid="map-go-here" onClick={() => (onGoTo ? onGoTo(selected.target!) : onGoToDistrict(selected.target!.districtId))}>{onGoTo ? 'Go there now' : selected.target.roadsOnly ? 'Go to Wuse II first' : `Go to ${districtById(selected.target.districtId)?.displayName}`}</button>
            </>
          )}
          {selected.reach === 'mapped' && <div style={{ fontSize: 13, color: '#cbd5e1', marginTop: 8 }}>{selected.area.endsWith('Abuja') || selected.area.endsWith('FCT') ? "This part of Abuja isn't built in 3D yet. Its roads are being added." : "This part of Nigeria isn't open to visit yet, so journeys can't start here."}</div>}
          {journey && <JourneyPanel dest={selected} onStarted={onClose} />}
        </div>
      )}
    </div>
  );
};

/** Abuja Estate (its walls and roads, where it stands in Wuse II) and New Dawn Community's plot and lane, as map lines, computed once. */
interface OwnGround { estate: { outline: LonLat[]; centre: LonLat; roads: { name: string | null; width: number; line: LonLat[] }[] }; community: LonLat[]; lane: LonLat[]; town: { centre: LonLat; roads: { width: number; line: LonLat[] }[] } | null }
let ownGroundCache: OwnGround | null = null;
function ownGround(): OwnGround {
  if (ownGroundCache) return ownGroundCache;
  const ll = ([X, Z]: readonly [number, number]): LonLat => { const g = worldToGeo(X, Z); return [g.lon, g.lat]; };
  const at = (s: number, u: number) => { const p = streetPoint(s, u); return ll(estateToAbuja(p.x, p.z)); };
  const side = (u: number) => Array.from({ length: 61 }, (_, i) => at(GROUNDS.sMin + ((GROUNDS.sMax - GROUNDS.sMin) * i) / 60, u));
  ownGroundCache = {
    estate: {
      outline: [...side(GROUNDS.uMin), ...side(GROUNDS.uMax).reverse()],
      centre: at((GROUNDS.sMin + GROUNDS.sMax) / 2, (GROUNDS.uMin + GROUNDS.uMax) / 2),
      roads: [
        { name: null, width: 7, line: LINK_CENTRELINE.map(ll) },
        { name: null, width: 7, line: estateStreetLine(6).map(ll) },
        ...estateNetworkRoads().map((r) => ({ name: r.name, width: r.width, line: r.points.map((su) => ll(estateSUToAbuja(su))) })),
      ],
    },
    lane: LANE_LINE.map(ll),
    town: TOWN_ALLOWED ? { centre: ll(TOWN_CENTRE), roads: TOWN_STREETS.map((r) => ({ width: r.width, line: r.line.map(ll) })) } : null,
    community: ([[PLOT.x0, PLOT.z0], [PLOT.x1, PLOT.z0], [PLOT.x1, PLOT.z1], [PLOT.x0, PLOT.z1]] as [number, number][]).map(ll),
  };
  return ownGroundCache;
}

function viewBBox(v: View, size: { w: number; h: number }): [number, number, number, number] {
  const lon0 = v.cx - size.w / 2 / v.ppd, lon1 = v.cx + size.w / 2 / v.ppd;
  const lat1 = invMercY(v.cy + size.h / 2 / v.ppd), lat0 = invMercY(v.cy - size.h / 2 / v.ppd);
  return [lon0, lat0, lon1, lat1];
}

