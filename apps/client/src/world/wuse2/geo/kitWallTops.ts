/**
 * The wall tops of the buildings the kit draws (GeoBuildings.tsx registers them, by OSM id, while they are drawn): the floor
 * the kit stands a building on and the height of its walls above it (for a pitched roof, its eave). A place's room inside such
 * a building keeps its ceiling under them (interiors/SiteRoom.tsx), or the roof would show through the ceiling: a recorded
 * height includes a pitched roof.
 */
export interface WallTop { floor0: number; eave: number }
const tops = new Map<number, WallTop>();
export const kitWallTops = {
  set(id: number, t: WallTop) { tops.set(id, t); },
  delete(id: number) { tops.delete(id); },
  get(id: number): WallTop | undefined { return tops.get(id); },
};
