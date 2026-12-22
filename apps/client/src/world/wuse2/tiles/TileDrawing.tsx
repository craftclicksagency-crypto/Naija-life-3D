import React from 'react';
import { GeoRoads } from '../GeoRoads';
import { TerrainMesh } from '../TerrainMesh';
import type { LoadedTile } from './tileData';

/** A section's ground and road surfaces. */
export const TileDrawing: React.FC<{ t: LoadedTile }> = React.memo(({ t }) => (
  <>
    <TerrainMesh T={t.T} groundY={t.groundY} />
    <GeoRoads groundY={t.groundY} show layers={t.layers} />
  </>
));
TileDrawing.displayName = 'TileDrawing';
