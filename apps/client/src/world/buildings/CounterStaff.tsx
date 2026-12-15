import React, { Suspense } from 'react';
import { GltfCharacter } from '../../character/GltfCharacter';
import { CHARACTER_ASSETS, type CharacterAssetId } from '../../character/config/characterAssets';
import { StreetCast, besidePlayer } from '../streetCast';

/**
 * A worker standing behind a counter, facing the customers (presentation only: no behaviour, no dialogue yet).
 * Rendered inside a building's InteriorLoader, so it exists only while the interior is loaded
 * (player within the building's interiorLoadRadius). Coordinates are the building's local frame.
 * A player wearing the worker's own model sees the worker in another one (streetCast.ts).
 */
export const CounterStaff: React.FC<{ x: number; z: number; yaw: number; assetId: CharacterAssetId; role: string }> = ({ x, z, yaw, assetId, role }) => {
  const model = besidePlayer(assetId, React.useContext(StreetCast)?.player);
  return (
    <Suspense fallback={null}>
      <GltfCharacter
        position={{ x, y: 0, z }}
        rotationY={yaw}
        velocity={{ x: 0, y: 0, z: 0 }}
        animation="idle"
        displayName={role}
        assetId={model}
        npc
        gender={CHARACTER_ASSETS[model].gender}
        clothColor={null}
      />
    </Suspense>
  );
};
