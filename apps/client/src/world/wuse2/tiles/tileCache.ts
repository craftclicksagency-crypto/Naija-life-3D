import { inSlices, type Job } from '../../../engine/timeSlice';
import { layerGrid } from '../geo/layerGrid';
import { prepareRoads } from '../GeoRoads';
import { prepareStyledBuildings } from '../GeoBuildings';
import { prepareTerrain } from '../TerrainMesh';
import { groundY as wuse2GroundY } from '../wuse2Data';
import { deriveTile, distanceToTile, type LoadedTile, type TileIndexEntry } from './tileData';
import { readTile } from './tileReader';

/** Everything a tile needs before it joins the world, a step at a time (the drawing parts find it ready when they mount). */
function* prepareTile(t: LoadedTile): Job {
  for (const l of Object.values(t.layers)) { layerGrid(l); yield; }
  yield* prepareTerrain(t.T, t.groundY);
  yield* prepareRoads(t.layers, t.groundY);
  if (t.styled.length) yield* prepareStyledBuildings({ buildings: t.styled, ids: t.ids, detailIds: t.detailIds, groundY: t.groundY, roadDistance: t.roadDistance, onRoadSurface: t.onRoadSurface });
}
/** The sections drawn round Abuja Estate: Wuse II takes them over as they are when the player walks out. */
const kept = new Map<string, LoadedTile>();
export function keepTiles(tiles: LoadedTile[]) { kept.clear(); for (const t of tiles) kept.set(t.entry.id, t); }
/** Sections already on show at a point (the player has just walked or driven out of the estate). */
export const keptNear = (x: number, z: number, within: number) => [...kept.values()].filter((t) => distanceToTile(t.entry, x, z) < within);

/** A section ready to be drawn and walked on: one already on show, else read and prepared in the background. */
export async function loadTile(e: TileIndexEntry, gone: () => boolean): Promise<LoadedTile | null> {
  const have = kept.get(e.id);
  if (have) return have;
  const { grey, roads } = await readTile(e);
  if (gone()) return null;
  const t = deriveTile(e, grey, roads, e.fct ? undefined : wuse2GroundY);
  await inSlices(prepareTile(t), gone);
  return gone() ? null : t;
}
