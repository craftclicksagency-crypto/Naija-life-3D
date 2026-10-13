import * as THREE from 'three';

/**
 * Axis-Aligned Bounding Box Collider
 */
export interface BoxCollider {
  type: 'box';
  id: string;
  min: THREE.Vector3;
  max: THREE.Vector3;
  label?: string;
}

/**
 * Vertical Cylinder Collider (e.g. bollards, lamp posts)
 */
export interface CylinderCollider {
  type: 'cylinder';
  id: string;
  center: THREE.Vector2; // X, Z
  radius: number;
  minY: number;
  maxY: number;
  label?: string;
}

export type WorldCollider = BoxCollider | CylinderCollider;

export class PhysicsWorld {
  private colliders: WorldCollider[] = [];
  public groundHeight: number = 0;
  public worldBounds = {
    minX: -32,
    maxX: 32,
    minZ: -32,
    maxZ: 32,
  };

  /**
   * Register a box collider
   */
  public addBox(id: string, center: [number, number, number], size: [number, number, number], label?: string) {
    const halfX = size[0] / 2;
    const halfY = size[1] / 2;
    const halfZ = size[2] / 2;

    this.colliders.push({
      type: 'box',
      id,
      min: new THREE.Vector3(center[0] - halfX, center[1] - halfY, center[2] - halfZ),
      max: new THREE.Vector3(center[0] + halfX, center[1] + halfY, center[2] + halfZ),
      label,
    });
  }

  /**
   * Register a cylinder collider
   */
  public addCylinder(id: string, x: number, z: number, radius: number, minY: number, maxY: number, label?: string) {
    this.colliders.push({
      type: 'cylinder',
      id,
      center: new THREE.Vector2(x, z),
      radius,
      minY,
      maxY,
      label,
    });
  }

  /** Interior ceilings (local frame rects + world y): the camera never rises above them inside. */
  public ceilings: { min: THREE.Vector2; max: THREE.Vector2; y: number }[] = [];

  /** World y of the ceiling over (x, z), or Infinity when outdoors. */
  public ceilingAt(x: number, z: number): number {
    if (this.ceilings.length === 0) return Infinity;
    let lx = x;
    let lz = z;
    if (this.frame) {
      this.frame.toLocal(x, z, this._xz);
      lx = this._xz.x;
      lz = this._xz.z;
    }
    for (const c of this.ceilings) {
      if (lx >= c.min.x && lx <= c.max.x && lz >= c.min.y && lz <= c.max.y) return c.y;
    }
    return Infinity;
  }

  /** Optional scene-provided ground height function (kerbs, sidewalks, aprons). */
  public groundSampler: ((x: number, z: number) => number) | null = null;

  public clear() {
    this.colliders = [];
    this.groundSampler = null;
    this.frame = null;
    this.ceilings = [];
  }

  /**
   * Distance along a ray to the first box collider it enters (camera obstruction).
   * Thin cylinders (poles, trunks) are ignored so the camera doesn't jitter around them.
   */
  public raycast(origin: THREE.Vector3, dir: THREE.Vector3, maxDist: number): number {
    if (this.frame && maxDist > 1e-6) {
      // Convert the segment into the local frame (the street bends gently, so a short
      // camera ray stays straight to within millimetres).
      this.frame.toLocal(origin.x, origin.z, this._xz);
      const o = new THREE.Vector3(this._xz.x, origin.y, this._xz.z);
      this.frame.toLocal(origin.x + dir.x * maxDist, origin.z + dir.z * maxDist, this._xz);
      const e = new THREE.Vector3(this._xz.x, origin.y + dir.y * maxDist, this._xz.z);
      const d = e.sub(o);
      const len = d.length();
      if (len < 1e-6) return maxDist;
      const hit = this.raycastLocal(o, d.divideScalar(len), len);
      return (hit / len) * maxDist;
    }
    return this.raycastLocal(origin, dir, maxDist);
  }

  private raycastLocal(origin: THREE.Vector3, dir: THREE.Vector3, maxDist: number): number {
    let best = maxDist;
    for (const col of this.colliders) {
      if (col.type !== 'box') continue;
      let tMin = 0;
      let tMax = best;
      let hit = true;
      for (const axis of ['x', 'y', 'z'] as const) {
        const o = origin[axis];
        const d = dir[axis];
        const lo = col.min[axis];
        const hi = col.max[axis];
        if (Math.abs(d) < 1e-8) {
          if (o < lo || o > hi) {
            hit = false;
            break;
          }
        } else {
          let t1 = (lo - o) / d;
          let t2 = (hi - o) / d;
          if (t1 > t2) [t1, t2] = [t2, t1];
          tMin = Math.max(tMin, t1);
          tMax = Math.min(tMax, t2);
          if (tMin > tMax) {
            hit = false;
            break;
          }
        }
      }
      if (hit && tMin > 0 && tMin < best) best = tMin;
    }
    return best;
  }

  /**
   * Resolve obstacle collisions for a player capsule/cylinder.
   * Modifies playerPos in place with wall-sliding resolution.
   */
  /**
   * Optional local frame (e.g. a curved street): colliders and worldBounds are then
   * expressed in local coordinates and every query is converted world ↔ local, so
   * axis-aligned boxes stay aligned with geometry that follows a curve.
   */
  public frame: {
    toLocal: (x: number, z: number, out: { x: number; z: number }) => void;
    toWorld: (x: number, z: number, out: { x: number; z: number }) => void;
  } | null = null;

  private _local = new THREE.Vector3();
  private _xz = { x: 0, z: 0 };

  public resolveObstacleCollision(
    playerPos: THREE.Vector3,
    playerRadius: number,
    playerHeight: number
  ): { collided: boolean; colliderLabel?: string } {
    if (!this.frame) return this.resolveLocal(playerPos, playerRadius, playerHeight);
    this.frame.toLocal(playerPos.x, playerPos.z, this._xz);
    const local = this._local.set(this._xz.x, playerPos.y, this._xz.z);
    const before = local.clone();
    const result = this.resolveLocal(local, playerRadius, playerHeight);
    if (local.x !== before.x || local.z !== before.z) {
      this.frame.toWorld(local.x, local.z, this._xz);
      playerPos.x = this._xz.x;
      playerPos.z = this._xz.z;
    }
    return result;
  }

  /** True when the point lies inside the playable bounds (with a tolerance in metres). */
  /**
   * True when a standing player (feet at y, given radius and height) would overlap no
   * collider at world (x, z). Same step tolerance as movement, so kerbs don't count.
   * Read-only: used to choose safe placements (e.g. getting out of a vehicle).
   */
  public isSpaceFree(x: number, y: number, z: number, radius: number, height: number): boolean {
    let lx = x;
    let lz = z;
    if (this.frame) {
      this.frame.toLocal(x, z, this._xz);
      lx = this._xz.x;
      lz = this._xz.z;
    }
    const minY = y;
    const maxY = y + height;
    const step = 0.25;
    for (const col of this.colliders) {
      if (col.type === 'box') {
        if (maxY <= col.min.y || minY + step >= col.max.y) continue;
        const cx = Math.max(col.min.x, Math.min(lx, col.max.x));
        const cz = Math.max(col.min.z, Math.min(lz, col.max.z));
        if ((lx - cx) ** 2 + (lz - cz) ** 2 < radius * radius) return false;
      } else {
        if (maxY <= col.minY || minY + step >= col.maxY) continue;
        if ((lx - col.center.x) ** 2 + (lz - col.center.y) ** 2 < (radius + col.radius) ** 2) return false;
      }
    }
    return true;
  }

  /** Removes colliders whose id starts with the given prefix (dynamic or test colliders). */
  public removeById(prefix: string) {
    this.colliders = this.colliders.filter((c) => !c.id.startsWith(prefix));
  }

  public isInsideBounds(x: number, z: number, tolerance = 0): boolean {
    let lx = x;
    let lz = z;
    if (this.frame) {
      this.frame.toLocal(x, z, this._xz);
      lx = this._xz.x;
      lz = this._xz.z;
    }
    const b = this.worldBounds;
    return lx >= b.minX - tolerance && lx <= b.maxX + tolerance && lz >= b.minZ - tolerance && lz <= b.maxZ + tolerance;
  }

  private resolveLocal(
    playerPos: THREE.Vector3,
    playerRadius: number,
    playerHeight: number
  ): { collided: boolean; colliderLabel?: string } {
    let hasCollided = false;
    let hitLabel: string | undefined;

    const playerMinY = playerPos.y;
    const playerMaxY = playerPos.y + playerHeight;
    const stepHeightTolerance = 0.25; // can step up curbs up to 25cm

    // Multiple iterations for corner resolving
    for (let iter = 0; iter < 3; iter++) {
      let resolvedThisIter = false;

      for (const col of this.colliders) {
        if (col.type === 'box') {
          // Check Y overlap with step threshold
          if (playerMaxY <= col.min.y || playerMinY + stepHeightTolerance >= col.max.y) {
            continue;
          }

          // Closest point on AABB in XZ
          const clampedX = Math.max(col.min.x, Math.min(playerPos.x, col.max.x));
          const clampedZ = Math.max(col.min.z, Math.min(playerPos.z, col.max.z));

          const dx = playerPos.x - clampedX;
          const dz = playerPos.z - clampedZ;
          const distSq = dx * dx + dz * dz;

          if (distSq < playerRadius * playerRadius) {
            const dist = Math.sqrt(distSq);
            hasCollided = true;
            hitLabel = col.label;

            if (dist > 0.0001) {
              const penetration = playerRadius - dist;
              playerPos.x += (dx / dist) * penetration;
              playerPos.z += (dz / dist) * penetration;
            } else {
              // Deep inside: push along nearest face
              const distToMinX = Math.abs(playerPos.x - col.min.x);
              const distToMaxX = Math.abs(playerPos.x - col.max.x);
              const distToMinZ = Math.abs(playerPos.z - col.min.z);
              const distToMaxZ = Math.abs(playerPos.z - col.max.z);

              const minPen = Math.min(distToMinX, distToMaxX, distToMinZ, distToMaxZ);
              if (minPen === distToMinX) playerPos.x = col.min.x - playerRadius;
              else if (minPen === distToMaxX) playerPos.x = col.max.x + playerRadius;
              else if (minPen === distToMinZ) playerPos.z = col.min.z - playerRadius;
              else playerPos.z = col.max.z + playerRadius;
            }
            resolvedThisIter = true;
          }
        } else if (col.type === 'cylinder') {
          if (playerMaxY <= col.minY || playerMinY + stepHeightTolerance >= col.maxY) {
            continue;
          }

          const dx = playerPos.x - col.center.x;
          const dz = playerPos.z - col.center.y;
          const minDist = playerRadius + col.radius;
          const distSq = dx * dx + dz * dz;

          if (distSq < minDist * minDist) {
            const dist = Math.sqrt(distSq);
            hasCollided = true;
            hitLabel = col.label;

            if (dist > 0.0001) {
              const push = minDist - dist;
              playerPos.x += (dx / dist) * push;
              playerPos.z += (dz / dist) * push;
            } else {
              playerPos.x += minDist;
            }
            resolvedThisIter = true;
          }
        }
      }

      // World outer boundary clamping
      if (playerPos.x < this.worldBounds.minX + playerRadius) {
        playerPos.x = this.worldBounds.minX + playerRadius;
        hasCollided = true;
      }
      if (playerPos.x > this.worldBounds.maxX - playerRadius) {
        playerPos.x = this.worldBounds.maxX - playerRadius;
        hasCollided = true;
      }
      if (playerPos.z < this.worldBounds.minZ + playerRadius) {
        playerPos.z = this.worldBounds.minZ + playerRadius;
        hasCollided = true;
      }
      if (playerPos.z > this.worldBounds.maxZ - playerRadius) {
        playerPos.z = this.worldBounds.maxZ - playerRadius;
        hasCollided = true;
      }

      if (!resolvedThisIter) break;
    }

    return { collided: hasCollided, colliderLabel: hitLabel };
  }

  /**
   * Sample the ground height under (x, z)
   * Handles sidewalks (raised 0.18m) and curbs
   */
  public getGroundHeight(x: number, z: number): number {
    if (this.groundSampler) return this.groundSampler(x, z);
    // Check if player is on the pavement sidewalk
    // Road runs along Z from -30 to +30, width = 7 (x: -3.5 to 3.5)
    // Sidewalks are at |x| > 3.5 and |x| < 7.5 with height = 0.18
    const absX = Math.abs(x);
    if (absX >= 3.6 && absX <= 7.5 && z >= -30 && z <= 30) {
      return 0.18; // Sidewalk elevation
    }
    return 0.0; // Flat road / base ground level
  }
}

// Global physics world singleton
export const physicsWorld = new PhysicsWorld();

if (import.meta.env.DEV) {
  (window as unknown as { __physics: PhysicsWorld }).__physics = physicsWorld;
}
