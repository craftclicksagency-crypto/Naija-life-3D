import type { WorldData } from './worldData';

/**
 * SYNTHETIC TEST FIXTURE. This is NOT Wuse II and NOT surveyed data.
 *
 * It exists only so the viewer (road ribbons, mitred corners, building prisms, grid, camera
 * modes, toggles) can be rendered and tested before the real dataset exists. It is loaded only
 * with `?greybox&fixture`, every feature is marked "fictional", and the viewer shows a warning.
 */
export const SYNTHETIC_FIXTURE: WorldData = {
  schema: 'naija-life-world/v0',
  name: 'SYNTHETIC TEST FIXTURE: NOT WUSE II',
  synthetic: true,
  crs: { name: 'local metres (fixture)', note: 'No geographic origin: this is not real-world data.' },
  sources: [{ id: 'fixture', name: 'Hand-written test geometry', licence: 'n/a (test only)', retrieved: '2026-10-18' }],
  roads: [
    { id: 'fx-road-a', name: 'SYNTHETIC ROAD A', highway: 'primary', width: 14, widthConfidence: 'fictional', confidence: 'fictional', sourceId: 'fixture', points: [[-140, 0], [0, 0], [140, 30]] },
    { id: 'fx-road-b', name: 'SYNTHETIC ROAD B', highway: 'residential', width: 8, widthConfidence: 'fictional', confidence: 'fictional', sourceId: 'fixture', points: [[40, -90], [40, 0], [40, 90]] },
  ],
  buildings: [
    { id: 'fx-b1', name: 'Test block 1', height: 18, heightConfidence: 'fictional', confidence: 'fictional', sourceId: 'fixture', footprint: [[-120, 14], [-70, 14], [-70, 44], [-120, 44]] },
    { id: 'fx-b2', name: 'Test block 2', height: 30, heightConfidence: 'fictional', confidence: 'fictional', sourceId: 'fixture', footprint: [[-55, 14], [20, 14], [20, 40], [-55, 40]] },
    { id: 'fx-b3', name: 'Test block 3 (L-shape)', height: 12, heightConfidence: 'fictional', confidence: 'fictional', sourceId: 'fixture', footprint: [[56, 16], [110, 16], [110, 36], [80, 36], [80, 64], [56, 64]] },
    { id: 'fx-b4', name: 'Test block 4', height: 9, heightConfidence: 'fictional', confidence: 'fictional', sourceId: 'fixture', footprint: [[-110, -50], [-60, -50], [-60, -20], [-110, -20]] },
  ],
  landmarks: [{ id: 'fx-l1', name: 'Fixture marker (origin)', x: 0, y: 0, confidence: 'fictional', sourceId: 'fixture' }],
};
