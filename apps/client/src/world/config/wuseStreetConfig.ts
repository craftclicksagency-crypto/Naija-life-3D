/**
 * Wuse 2-inspired Street Environment Configuration
 * 
 * Defines the spatial layout, lot dimensions, building placements,
 * street furniture coordinates, and collision boundaries for the
 * polished walkable street section in Wuse 2, Abuja.
 */

export interface BuildingConfig {
  id: string;
  type: 'retail' | 'residential' | 'shop';
  name: string;
  position: [number, number, number];
  dimensions: [number, number, number]; // width (X), height (Y), depth (Z)
  rotationY?: number;
}

export interface TreeConfig {
  id: string;
  position: [number, number, number];
  scale: number;
  type: 'shade_tree' | 'palm' | 'planter_shrub';
}

export interface StreetLightConfig {
  id: string;
  position: [number, number, number];
  rotationY: number;
}

export interface PropConfig {
  id: string;
  position: [number, number, number];
  rotationY?: number;
}

export const WUSE_STREET_CONFIG = {
  // Street segment dimensions (meters)
  streetLength: 60,
  roadWidth: 7.4,       // X: -3.7 to 3.7
  sidewalkWidth: 4.0,   // West: -7.7 to -3.7, East: 3.7 to 7.7
  sidewalkHeight: 0.18, // 18cm elevation above road
  drainageWidth: 0.45,  // Stormwater drain channel width
  drainageDepth: 0.22,

  // World bounds for collision clamping
  bounds: {
    minX: -32,
    maxX: 32,
    minZ: -32,
    maxZ: 32,
  },

  // Buildings layout
  buildings: [
    // West Side (Residential Zone): Gated compound with 2-storey villas & boundary wall
    {
      id: 'villa_compound_north',
      type: 'residential',
      name: 'Maitama-Wuse Residences (Villa 1)',
      position: [-14.5, 0, -14],
      dimensions: [12, 7.8, 24],
      rotationY: 0,
    },
    {
      id: 'villa_compound_south',
      type: 'residential',
      name: 'Maitama-Wuse Residences (Villa 2)',
      position: [-14.5, 0, 14],
      dimensions: [12, 7.8, 24],
      rotationY: 0,
    },

    // East Side (Commercial Zone): Contemporary Retail Plaza & Neighbourhood Shop
    {
      id: 'commercial_retail_plaza',
      type: 'retail',
      name: 'Adetokunbo Ademola Retail Plaza',
      position: [14.8, 0, -8],
      dimensions: [12.5, 8.4, 36],
      rotationY: 0,
    },
    {
      id: 'neighbourhood_shop',
      type: 'shop',
      name: 'Mama Chidi Boutique Provisions & Cafe',
      position: [10.2, 0, 16],
      dimensions: [6.8, 4.2, 8.5],
      rotationY: 0,
    },
  ] as BuildingConfig[],

  // Street Trees & Landscaping
  trees: [
    // West sidewalk mature shade trees (paving cutouts)
    { id: 'tree_w1', position: [-5.6, 0.18, -20], scale: 1.1, type: 'shade_tree' },
    { id: 'tree_w2', position: [-5.6, 0.18, -6], scale: 1.0, type: 'shade_tree' },
    { id: 'tree_w3', position: [-5.6, 0.18, 8], scale: 1.15, type: 'shade_tree' },
    { id: 'tree_w4', position: [-5.6, 0.18, 22], scale: 0.95, type: 'shade_tree' },

    // Tropical Palms peeking over the residential perimeter wall
    { id: 'palm_w1', position: [-8.8, 0, -18], scale: 1.2, type: 'palm' },
    { id: 'palm_w2', position: [-8.8, 0, -2], scale: 1.1, type: 'palm' },
    { id: 'palm_w3', position: [-8.8, 0, 12], scale: 1.3, type: 'palm' },

    // East sidewalk manicured shrubs in modern planters
    { id: 'shrub_e1', position: [5.6, 0.18, -24], scale: 0.9, type: 'planter_shrub' },
    { id: 'shrub_e2', position: [5.6, 0.18, -14], scale: 0.9, type: 'planter_shrub' },
    { id: 'shrub_e3', position: [5.6, 0.18, -2], scale: 0.9, type: 'planter_shrub' },
    { id: 'shrub_e4', position: [5.6, 0.18, 10], scale: 0.9, type: 'planter_shrub' },
    { id: 'shrub_e5', position: [5.6, 0.18, 24], scale: 0.9, type: 'planter_shrub' },
  ] as TreeConfig[],

  // Solar Streetlights along the kerb line
  streetlights: [
    { id: 'light_w1', position: [-4.2, 0.18, -16], rotationY: Math.PI / 2 },
    { id: 'light_w2', position: [-4.2, 0.18, 14], rotationY: Math.PI / 2 },
    { id: 'light_e1', position: [4.2, 0.18, -22], rotationY: -Math.PI / 2 },
    { id: 'light_e2', position: [4.2, 0.18, 4], rotationY: -Math.PI / 2 },
    { id: 'light_e3', position: [4.2, 0.18, 22], rotationY: -Math.PI / 2 },
  ] as StreetLightConfig[],

  // Street furniture coordinates
  benches: [
    { id: 'bench_w1', position: [-6.8, 0.18, -12], rotationY: Math.PI / 2 },
    { id: 'bench_w2', position: [-6.8, 0.18, 16], rotationY: Math.PI / 2 },
  ] as PropConfig[],

  bins: [
    { id: 'bin_w1', position: [-4.6, 0.18, -10] },
    { id: 'bin_e1', position: [4.6, 0.18, 8] },
  ] as PropConfig[],
};
