import React, { useEffect } from 'react';
import { physicsWorld } from '../engine/physics/collision';
import { RoadAndSidewalk } from './components/RoadAndSidewalk';
import { ResidentialCompound } from './components/buildings/ResidentialCompound';
import { RetailPlaza } from './components/buildings/RetailPlaza';
import { NeighbourhoodShop } from './components/buildings/NeighbourhoodShop';
import { StreetVegetation } from './components/vegetation/StreetVegetation';
import { StreetProps } from './components/StreetProps';
import { EnvironmentLighting } from './components/EnvironmentLighting';
import { WUSE_STREET_CONFIG } from './config/wuseStreetConfig';

interface WuseStreetSceneProps {
  shadows?: boolean;
  shadowMapSize?: number;
}

/**
 * Wuse 2-inspired Walkable Street Scene
 * 
 * Modular architectural streetscape matching the Wuse 2 Street Life reference:
 * - Left (West): High-end residential villas with boundary walls, pillars, and tropical gardens.
 * - Right (East): Contemporary two-storey retail plaza with recessed storefronts + neighbourhood shop.
 * - Center: 60m walkable corridor with realistic asphalt, paved sidewalks, drainage channels,
 *   solar streetlights, benches, and shade trees.
 * - Registers exact physics colliders for all structures, fences, and street obstacles.
 */
export const WuseStreetScene: React.FC<WuseStreetSceneProps> = ({
  shadows = true,
  shadowMapSize = 1024,
}) => {
  useEffect(() => {
    physicsWorld.clear();

    // 1. Boundary Wall & Residential Compound Colliders (West Side)
    // Front boundary walls along the sidewalk edge (X ≈ -7.9)
    physicsWorld.addBox('res_wall_north', [-7.9, 1.2, -14], [0.6, 2.4, 24], 'Residential Boundary Wall');
    physicsWorld.addBox('res_wall_south', [-7.9, 1.2, 14], [0.6, 2.4, 24], 'Residential Boundary Wall');

    // Residential villas behind boundary wall
    physicsWorld.addBox('villa_north', [-14.5, 3.8, -14], [11, 7.6, 22], 'Residential Villa (North)');
    physicsWorld.addBox('villa_south', [-14.5, 3.8, 14], [11, 7.6, 22], 'Residential Villa (South)');

    // 2. Commercial Retail Plaza (East Side, X ≈ 14.8)
    physicsWorld.addBox('retail_plaza', [14.8, 4.2, -8], [12, 8.4, 34], 'Retail Plaza Building');

    // 3. Neighbourhood Boutique Shop (Mama Chidi Provisions, X ≈ 10.2g, Z ≈ 16)
    physicsWorld.addBox('neighbourhood_shop', [10.2, 2.2, 16], [6.6, 4.4, 8.4], 'Mama Chidi Boutique');

    // 4. Parked Sedan Vehicle in retail parking apron (X ≈ 7.8, Z ≈ -10)
    physicsWorld.addBox('sedan_parked', [7.8, 0.75, -10], [4.8, 1.5, 2.2], 'Parked Sedan');

    // 5. Mature Shade Trees along West Sidewalk (Cylinder colliders for trunks)
    WUSE_STREET_CONFIG.trees.forEach((tree) => {
      if (tree.type === 'shade_tree') {
        physicsWorld.addCylinder(tree.id, tree.position[0], tree.position[2], 0.28, 0, 3.5, 'Shade Tree');
      } else if (tree.type === 'planter_shrub') {
        // Planter box collider
        physicsWorld.addBox(tree.id, [tree.position[0], 0.35, tree.position[2]], [1.1, 0.7, 1.1], 'Planter Box');
      }
    });

    // 6. Solar Streetlights (Cylinder colliders for steel masts)
    WUSE_STREET_CONFIG.streetlights.forEach((lamp) => {
      physicsWorld.addCylinder(lamp.id, lamp.position[0], lamp.position[2], 0.16, 0, 6.0, 'Solar Streetlight');
    });

    // 7. Outer World Boundary Limits (clamping within test section)
    const { minX, maxX, minZ, maxZ } = WUSE_STREET_CONFIG.bounds;
    physicsWorld.addBox('bound_north', [0, 2, maxZ + 0.5], [64, 4, 1], 'District Boundary North');
    physicsWorld.addBox('bound_south', [0, 2, minZ - 0.5], [64, 4, 1], 'District Boundary South');
    physicsWorld.addBox('bound_east', [maxX + 0.5, 2, 0], [1, 4, 64], 'District Boundary East');
    physicsWorld.addBox('bound_west', [minX - 0.5, 2, 0], [1, 4, 64], 'District Boundary West');

    return () => {
      physicsWorld.clear();
    };
  }, []);

  return (
    <group>
      {/* Daylight & Sky Atmosphere */}
      <EnvironmentLighting shadows={shadows} shadowMapSize={shadowMapSize} />

      {/* Roadway, Paved Sidewalks, Drainage Channels, Striped Kerbs */}
      <RoadAndSidewalk />

      {/* West Side: Gated Residential Compound Villas */}
      <ResidentialCompound position={[-14.5, 0, -14]} />
      <ResidentialCompound position={[-14.5, 0, 14]} />

      {/* East Side: Contemporary Retail Plaza & Neighbourhood Shop */}
      <RetailPlaza position={[14.8, 0, -8]} />
      <NeighbourhoodShop position={[10.2, 0, 16]} />

      {/* Trees, Palms, and Manicured Planters */}
      <StreetVegetation />

      {/* Solar Streetlights, Benches, Bins, and Parked Vehicle */}
      <StreetProps />
    </group>
  );
};
