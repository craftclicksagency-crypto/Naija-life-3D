/**
 * Parsing of OSM tag values the way real data writes them.
 *
 * A value is "exact" when it is a plain number (optionally with a metre or foot unit). Anything that needed
 * interpretation (a list such as "12;14", an approximation such as "~10" or ">10") is returned with exact=false so the
 * caller can label it an estimate instead of a verified value. A tag that is present but cannot be read is reported
 * as { unparseable: true } so the owner can see data being ignored.
 */

const FT = 0.3048;
/** No road is wider, and no Abuja building taller, than this: a bigger number is a typo or a hostile value, not data. */
const MAX_METRES = 1000;
const MAX_COUNT = 200;

/** @returns {null | {value:number, exact:boolean} | {unparseable:true, raw:string}} null when the tag is absent */
export function parseMetres(raw) {
  if (raw == null || String(raw).trim() === '') return null;
  const s = String(raw).trim();
  const parts = s.split(';').map((p) => p.trim()).filter(Boolean);
  const first = parts[0] ?? '';
  const isList = parts.length > 1;
  // feet and inches: 10'6" or 10'
  let m = first.match(/^(\d+(?:\.\d+)?)\s*'\s*(?:(\d+(?:\.\d+)?)\s*"?)?$/);
  if (m) {
    const value = Number(m[1]) * FT + (m[2] ? Number(m[2]) * 0.0254 : 0);
    return value > 0 && Number.isFinite(value) && value <= MAX_METRES ? { value, exact: !isList } : { unparseable: true, raw: s };
  }
  m = first.match(/^([~<>≈]?)\s*(\d+(?:[.,]\d+)?)\s*(m|metre|metres|meter|meters|ft|feet)?$/i);
  if (!m) return { unparseable: true, raw: s };
  let value = Number(m[2].replace(',', '.'));
  if (/^(ft|feet)$/i.test(m[3] ?? '')) value *= FT;
  if (!(value > 0) || !Number.isFinite(value) || value > MAX_METRES) return { unparseable: true, raw: s };
  return { value, exact: !m[1] && !isList };
}

/** Counts such as lanes or building:levels. Same return shape as parseMetres (value is a whole number >= 1). */
export function parseCount(raw) {
  if (raw == null || String(raw).trim() === '') return null;
  const s = String(raw).trim();
  const parts = s.split(/[;-]/).map((p) => p.trim()).filter(Boolean);
  const m = (parts[0] ?? '').match(/^(\d+)$/);
  if (!m || Number(m[1]) < 1 || Number(m[1]) > MAX_COUNT) return { unparseable: true, raw: s };
  return { value: Number(m[1]), exact: parts.length === 1 };
}

/** OSM writes a one-way road as yes, 1, true, -1 or reverse. */
export function isOneway(tags) {
  return ['yes', '1', 'true', '-1', 'reverse'].includes(String(tags?.oneway ?? '').toLowerCase());
}

/** Vertical level of a way: the layer tag, defaulting to 0. Bridges and tunnels without a layer tag count as +1 and -1. */
export function layerOf(tags) {
  const n = Number(String(tags?.layer ?? '').trim());
  if (Number.isFinite(n) && String(tags?.layer ?? '').trim() !== '') return n;
  if (tags?.bridge && tags.bridge !== 'no') return 1;
  if (tags?.tunnel && tags.tunnel !== 'no') return -1;
  return 0;
}

/** highway=* values that are not a road a person could use today. */
export const SKIP_HIGHWAY = new Set(['proposed', 'construction', 'abandoned', 'razed', 'platform', 'elevator', 'corridor', 'bus_stop', 'services', 'rest_area']);

/** Trim, collapse runs of spaces (including non-breaking ones) and use one Unicode form, so one road is one name. */
export function cleanName(name) {
  if (name == null) return undefined;
  const t = String(name).normalize('NFC').replace(/[\s\u00a0]+/g, ' ').trim();
  return t === '' ? undefined : t;
}

const ABBREVIATIONS = [[/\bcres\.?$/, 'crescent'], [/\bst\.?$/, 'street'], [/\brd\.?$/, 'road'], [/\bave?\.?$/, 'avenue'], [/\bdr\.?$/, 'drive']];
/** A comparison key for a road name: no case, accents, odd spaces or trailing abbreviations ("Aminu Kano Cres." = "aminu kano crescent"). */
export function nameKey(name) {
  const t = (cleanName(name) ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
  return ABBREVIATIONS.reduce((acc, [re, full]) => acc.replace(re, full), t);
}
