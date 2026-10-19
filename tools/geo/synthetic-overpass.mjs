/**
 * SYNTHETIC TEST DATA shaped like an Overpass "out body geom" response, built from known metre
 * positions so the converter's expected results are exact. It is not Wuse II and is never shipped.
 */
import { makeProjection } from './projection.mjs';

export const SYNTHETIC_ORIGIN = { lat: 9.08, lon: 7.47 }; // arbitrary test origin
const proj = makeProjection(SYNTHETIC_ORIGIN);
const ll = (x, y) => proj.inverse(x, y);
export const SYNTHETIC_PARAMS = { centerLat: SYNTHETIC_ORIGIN.lat, centerLon: SYNTHETIC_ORIGIN.lon, halfSizeMetres: 150 };

let nextNode = 1000;
const nodeIds = new Map();
const nodeAt = (x, y) => {
  const k = `${x},${y}`;
  if (!nodeIds.has(k)) nodeIds.set(k, nextNode++);
  return nodeIds.get(k);
};
export const way = (id, tags, pts) => ({ type: 'way', id, tags, nodes: pts.map(([x, y]) => nodeAt(x, y)), geometry: pts.map(([x, y]) => ll(x, y)) });

export const SYNTHETIC_OVERPASS = {
  elements: [
    // Main road, split into two OSM ways that meet end to end at (0,0): a continuation, not a junction.
    way(1, { highway: 'primary', name: 'Test Crescent', lanes: '4' }, [[-250, 0], [-80, 0], [0, 0]]),
    way(2, { highway: 'primary', name: 'Test Crescent', lanes: '4' }, [[0, 0], [60, 0], [250, 0]]),
    // Two crossing streets that share a node with the main road, as real OSM junctions do (a node on both ways).
    way(3, { highway: 'residential', name: 'Alpha Street', width: '8 m' }, [[-80, -120], [-80, 0], [-80, 120]]),
    way(4, { highway: 'tertiary', name: 'Beta Street' }, [[60, 0], [60, 100]]),
    // A path wholly outside the 150 m window.
    way(5, { highway: 'footway' }, [[400, 400], [450, 450]]),
    // Buildings: height tag, levels tag, nothing, and one outside the window.
    way(10, { building: 'yes', height: '24' }, [[-120, 20], [-90, 20], [-90, 50], [-120, 50], [-120, 20]]),
    way(11, { building: 'commercial', 'building:levels': '5' }, [[20, 20], [50, 20], [50, 45], [20, 45], [20, 20]]),
    way(12, { building: 'yes' }, [[80, -60], [110, -60], [110, -30], [80, -30], [80, -60]]),
    way(13, { building: 'yes' }, [[500, 500], [520, 500], [520, 520], [500, 520], [500, 500]]),
    { type: 'relation', id: 20, tags: { building: 'yes', type: 'multipolygon' }, members: [] },
    // A named place.
    { type: 'node', id: 30, lat: ll(10, 30).lat, lon: ll(10, 30).lon, tags: { name: 'Test Cafe', amenity: 'cafe' } },
  ],
};

