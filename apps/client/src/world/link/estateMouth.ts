/**
 * The mouth of Abuja Estate's entrance road on the real street it joins (abujaLink.ts): the 13 m from the street's OpenStreetMap
 * centreline to the estate. Like the New Dawn lane (newDawnLane.ts) it is a separate patch on the street's section, never written to the
 * OpenStreetMap files: it opens the kerb, rounds the corners and adds the asphalt. Built by tools/geo/build-estate-mouth.mjs.
 *
 * Pure: the tile loader, the builder and the tests use it.
 */
import { D0, ENTRANCE_OSM_WAY, LINK_NAME, T, type XZ } from './abujaLink.ts';

export const MOUTH_TILE = 'wuse2-sq3_3';
export const MOUTH_FILE = '/geo/fictional/estate-mouth.json';
export const MOUTH_LINE: XZ[] = [D0, T];
export const MOUTH_WIDTH = 7;
export const MOUTH_JOINS = ENTRANCE_OSM_WAY;
export const MOUTH_NAME = LINK_NAME;
