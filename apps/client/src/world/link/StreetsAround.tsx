import React, { useEffect, useRef, useState } from 'react';
import { localPlayerMotion } from '../../engine/playerMotion';
import { TileDrawing } from '../wuse2/tiles/TileDrawing';
import { distanceToTile, tileIndex, type LoadedTile } from '../wuse2/tiles/tileData';
import { keepTiles, loadTile } from '../wuse2/tiles/tileCache';
import { tileStore } from '../wuse2/tiles/tileStore';
import { estateToAbuja } from './abujaLink';
import { ABUJA_TO_ESTATE, lampsInEstate } from './estateFrame';
import { Roadside } from '../wuse2/roadside/Roadside';
import { ESTATE_BOX } from './estatePad';

/**
 * Wuse II round Abuja Estate, as seen from inside it: the real sections themselves (OpenStreetMap roads, the levelled and
 * natural ground), at their true place. Only drawn: the estate's walls keep the player in, and past its entrance Wuse II takes
 * over with the same sections, already loaded (tileCache.ts). Data © OpenStreetMap contributors (ODbL).
 */
const LOAD_M = 170, DROP_M = 320;

export const StreetsAround: React.FC<{ active: boolean }> = ({ active }) => {
  // coming in by road: the sections Wuse II has on show go on being drawn, without a gap
  const [tiles, setTiles] = useState<LoadedTile[]>(() => tileStore.list().filter((t) => near(t)));
  const now = useRef(tiles); now.current = tiles;
  useEffect(() => {
    if (!active) return;
    let live = true, busy = false;
    const tick = async () => {
      if (busy) return;
      busy = true;
      try {
        const index = await tileIndex(), [x, z] = estateToAbuja(localPlayerMotion.position.x, localPlayerMotion.position.z);
        const next = index.filter((e) => distanceToTile(e, x, z) < LOAD_M && !now.current.some((t) => t.entry.id === e.id)).sort((a, b) => distanceToTile(a, x, z) - distanceToTile(b, x, z))[0];
        const stay = now.current.filter((t) => distanceToTile(t.entry, x, z) < DROP_M);
        const more = next ? await loadTile(next, () => !live) : null;
        if (!live) return;
        if (more || stay.length !== now.current.length) setTiles(more ? [...stay, more] : stay);
      } catch (e) { console.error('streets around the estate:', e); } finally { busy = false; }
    };
    void tick();
    const timer = setInterval(() => void tick(), 700);
    return () => { live = false; clearInterval(timer); };
  }, [active]);
  useEffect(() => { keepTiles(tiles); }, [tiles]);
  return (
    <group name="streets-around-estate" matrixAutoUpdate={false} matrix={ABUJA_TO_ESTATE}>
      {tiles.map((t) => <TileDrawing key={t.entry.id} t={t} />)}
      <Roadside ids={tiles.map((t) => t.entry.id)} place={lampsInEstate} />
    </group>
  );
};
function near(t: LoadedTile) {
  const b = t.entry.bounds, m = DROP_M;
  return b.min[0] < ESTATE_BOX.max[0] + m && b.max[0] > ESTATE_BOX.min[0] - m && b.min[1] < ESTATE_BOX.max[1] + m && b.max[1] > ESTATE_BOX.min[1] - m;
}
