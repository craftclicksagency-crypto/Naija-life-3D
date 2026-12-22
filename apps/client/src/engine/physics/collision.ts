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

/**
 * Collider kinds for large geographic worlds (Wuse II): arbitrary-orientation building
 * footprints (polygon prisms), wall segments with a thickness, and posts/trunks (circles),
 * kept in a uniform spatial grid so each query only visits nearby colliders. The original box
 * and cylinder colliders (Abuja Estate) are untouched and handled exactly as before.
 */
export type GridCollider =
  | { kind: 'polygon'; id: string; pts: [number, number][]; minY: number; maxY: number; label?: string; bbox: [number, number, number, number] }
  | { kind: 'segment'; id: string; a: [number, number]; b: [number, number]; halfWidth: number; minY: number; maxY: number; label?: string; bbox: [number, number, number, number] }
  | { kind: 'circle'; id: string; x: number; z: number; radius: number; minY: number; maxY: number; label?: string; bbox: [number, number, number, number] };

const GRID_CELL = 8;

function pointInPolygon(x: number, z: number, pts: [number, number][]) {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, zi] = pts[i], [xj, zj] = pts[j];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}
/** Closest point on segment a-b to (x, z). */
function closestOnSegment(x: number, z: number, ax: number, az: number, bx: number, bz: number, out: { x: number; z: number }) {
  const dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz;
  const t = L2 > 1e-12 ? Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / L2)) : 0;
  out.x = ax + dx * t;
  out.z = az + dz * t;
}

/** Point in a convex polygon (either winding), optionally with a tolerance outside its edges. */
export function inConvex(poly: [number, number][], x: number, z: number, tol = 0): boolean {
  let area = 0;
  for (let i = 0; i < poly.length; i++) { const a = poly[i], b = poly[(i + 1) % poly.length]; area += a[0] * b[1] - b[0] * a[1]; }
  const sign = Math.sign(area) || 1; // winding of the polygon
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length];
    const ex = b[0] - a[0], ez = b[1] - a[1], L = Math.hypot(ex, ez) || 1;
    const cross = (ex * (z - a[1]) - ez * (x - a[0])) / L; // signed distance to the edge line
    if (cross * sign < -tol) return false;
  }
  return true;
}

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
   * Extra walkable areas beyond worldBounds (convex polygons, counter-clockwise or clockwise, in the
   * same local frame), e.g. a road corridor leaving the area. Empty: exactly the rectangle as before.
   */
  public boundsExtensions: [number, number][][] = [];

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
  /** Optional lowest camera height at (x, z) (terrain worlds); null = the original fixed 0.4 m. */
  public cameraFloor: ((x: number, z: number) => number) | null = null;
  /** The local player's ground where an interior has floors above one another (null: not there; see getPlayerGroundHeight). */
  public playerGround: ((x: number, z: number, y: number) => number | null) | null = null;

  // ---- grid colliders (geographic worlds)
  private grid = new Map<number, number[]>();
  private gridColliders: (GridCollider | null)[] = [];
  private gridKey = (i: number, j: number) => (i + 32768) * 65536 + (j + 32768);
  private gridSeen = new Uint32Array(0);
  private gridStamp = 0;
  private _c = { x: 0, z: 0 };

  /** Take out the grid colliders whose id matches exactly (a building while the player is in its room); put back with restoreColliders. */
  public takeColliders(match: (id: string) => boolean): GridCollider[] {
    const out: GridCollider[] = [];
    for (let i = 0; i < this.gridColliders.length; i++) { const c = this.gridColliders[i]; if (c && match(c.id)) { out.push(c); this.gridColliders[i] = null; } }
    return out;
  }
  public restoreColliders(cs: GridCollider[]) {
    for (const c of cs) this.addGrid(c);
  }

  private addGrid(c: GridCollider) {
    const idx = this.gridColliders.length;
    this.gridColliders.push(c);
    const [x0, z0, x1, z1] = c.bbox;
    for (let i = Math.floor(x0 / GRID_CELL); i <= Math.floor(x1 / GRID_CELL); i++)
      for (let j = Math.floor(z0 / GRID_CELL); j <= Math.floor(z1 / GRID_CELL); j++) {
        const k = this.gridKey(i, j);
        const l = this.grid.get(k);
        if (l) l.push(idx); else this.grid.set(k, [idx]);
      }
  }
  /** Footprint prism (any orientation, convex or not). Points in world x/z (or the local frame if one is set). */
  public addPolygon(id: string, pts: [number, number][], minY: number, maxY: number, label?: string) {
    const xs = pts.map((q) => q[0]), zs = pts.map((q) => q[1]);
    this.addGrid({ kind: 'polygon', id, pts, minY, maxY, label, bbox: [Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs)] });
  }
  /** Wall from a to b with a total thickness. */
  public addSegment(id: string, a: [number, number], b: [number, number], thickness: number, minY: number, maxY: number, label?: string) {
    const h = thickness / 2;
    this.addGrid({ kind: 'segment', id, a, b, halfWidth: h, minY, maxY, label, bbox: [Math.min(a[0], b[0]) - h, Math.min(a[1], b[1]) - h, Math.max(a[0], b[0]) + h, Math.max(a[1], b[1]) + h] });
  }
  /** Post, trunk or column in the spatial grid (many of them). */
  public addCircle(id: string, x: number, z: number, radius: number, minY: number, maxY: number, label?: string) {
    this.addGrid({ kind: 'circle', id, x, z, radius, minY, maxY, label, bbox: [x - radius, z - radius, x + radius, z + radius] });
  }
  // ---- moving cars (few, updated every frame; not in the grid)
  private dynamics = new Map<string, GridCollider & { kind: 'polygon' }>();
  /** A collider that queries skip (the car being stepped: no collision with itself). */
  public ignoreDynamic: string | null = null;
  /**
   * A moving car's footprint (world x, z corners; a convex polygon prism), replaced in place each call.
   * Seen by movement, isSpaceFree and car physics like any obstacle; not by camera or sight raycasts
   * (a passing car is not a wall). Removed by removeDynamic, removeById (prefix) or clear().
   */
  public setDynamicPolygon(id: string, pts: [number, number][], minY: number, maxY: number, label?: string) {
    let c = this.dynamics.get(id);
    if (!c) { c = { kind: 'polygon', id, pts: pts.map(() => [0, 0] as [number, number]), minY, maxY, label, bbox: [0, 0, 0, 0] }; this.dynamics.set(id, c); }
    if (c.pts.length !== pts.length) c.pts = pts.map(() => [0, 0] as [number, number]);
    let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
    for (let i = 0; i < pts.length; i++) {
      let x = pts[i][0], z = pts[i][1];
      if (this.frame) { this.frame.toLocal(x, z, this._xz); x = this._xz.x; z = this._xz.z; }
      c.pts[i][0] = x; c.pts[i][1] = z;
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (z < z0) z0 = z; if (z > z1) z1 = z;
    }
    c.bbox[0] = x0; c.bbox[1] = z0; c.bbox[2] = x1; c.bbox[3] = z1;
    c.minY = minY; c.maxY = maxY; c.label = label;
  }
  public removeDynamic(id: string) { this.dynamics.delete(id); }
  /** Run a query as if one moving car were not there (a car checking the space around itself). */
  public withoutDynamic<T>(id: string | null, fn: () => T): T {
    const prev = this.ignoreDynamic;
    this.ignoreDynamic = id;
    try { return fn(); } finally { this.ignoreDynamic = prev; }
  }
  /** The label of a moving-car collider within r of (world x, z), if any (e.g. 'Traffic'). */
  public dynamicLabelAt(x: number, z: number, r: number): string | null {
    let lx = x, lz = z;
    if (this.frame) { this.frame.toLocal(x, z, this._xz); lx = this._xz.x; lz = this._xz.z; }
    for (const c of this.dynamics.values()) {
      if (c.id === this.ignoreDynamic || lx < c.bbox[0] - r || lx > c.bbox[2] + r || lz < c.bbox[1] - r || lz > c.bbox[3] + r) continue;
      const probe = { x: lx, z: lz };
      if (this.pushOutGrid(c, probe, r)) return c.label ?? null;
    }
    return null;
  }
  /** Moving-car colliders (diagnostics, tests). */
  public dynamicIds() { return [...this.dynamics.keys()]; }
  private withDynamics = true;
  /** Grid colliders near a box (each once), plus the moving cars there. */
  private gridNear(x0: number, z0: number, x1: number, z1: number, out: GridCollider[]) {
    out.length = 0;
    if (this.withDynamics) for (const c of this.dynamics.values()) if (c.id !== this.ignoreDynamic && c.bbox[0] <= x1 && c.bbox[2] >= x0 && c.bbox[1] <= z1 && c.bbox[3] >= z0) out.push(c);
    if (!this.gridColliders.length) return out;
    if (this.gridSeen.length < this.gridColliders.length) this.gridSeen = new Uint32Array(this.gridColliders.length * 2);
    const stamp = ++this.gridStamp;
    for (let i = Math.floor(x0 / GRID_CELL); i <= Math.floor(x1 / GRID_CELL); i++)
      for (let j = Math.floor(z0 / GRID_CELL); j <= Math.floor(z1 / GRID_CELL); j++) {
        const l = this.grid.get(this.gridKey(i, j));
        if (!l) continue;
        for (const idx of l) {
          if (this.gridSeen[idx] === stamp) continue;
          this.gridSeen[idx] = stamp;
          const c = this.gridColliders[idx];
          if (c) out.push(c);
        }
      }
    return out;
  }
  private _near: GridCollider[] = [];
  /** Number of grid colliders (diagnostics). */
  public get gridCount() { return this.gridColliders.filter(Boolean).length; }

  /** Push a circle (x, z, radius) out of one grid collider; returns true if it moved. */
  private pushOutGrid(c: GridCollider, p: { x: number; z: number }, r: number): boolean {
    const q = this._c;
    if (c.kind === 'circle') {
      const dx = p.x - c.x, dz = p.z - c.z, min = r + c.radius, d2 = dx * dx + dz * dz;
      if (d2 >= min * min) return false;
      const d = Math.sqrt(d2);
      if (d > 1e-4) { p.x += (dx / d) * (min - d); p.z += (dz / d) * (min - d); } else p.x += min;
      return true;
    }
    if (c.kind === 'segment') {
      closestOnSegment(p.x, p.z, c.a[0], c.a[1], c.b[0], c.b[1], q);
      const dx = p.x - q.x, dz = p.z - q.z, min = r + c.halfWidth, d2 = dx * dx + dz * dz;
      if (d2 >= min * min) return false;
      const d = Math.sqrt(d2);
      if (d > 1e-4) { p.x += (dx / d) * (min - d); p.z += (dz / d) * (min - d); }
      else { const ex = c.b[0] - c.a[0], ez = c.b[1] - c.a[1], L = Math.hypot(ex, ez) || 1; p.x += (-ez / L) * min; p.z += (ex / L) * min; }
      return true;
    }
    // polygon: nearest edge point
    let best = Infinity, bx = 0, bz = 0, ex = 0, ez = 0;
    const pts = c.pts;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      closestOnSegment(p.x, p.z, pts[j][0], pts[j][1], pts[i][0], pts[i][1], q);
      const d2 = (p.x - q.x) ** 2 + (p.z - q.z) ** 2;
      if (d2 < best) { best = d2; bx = q.x; bz = q.z; ex = pts[i][0] - pts[j][0]; ez = pts[i][1] - pts[j][1]; }
    }
    const inside = pointInPolygon(p.x, p.z, pts);
    const d = Math.sqrt(best);
    if (!inside && d >= r) return false;
    if (inside) {
      // out through the nearest edge: along (edge point - p), or the edge normal if on the edge
      let nx = bx - p.x, nz = bz - p.z;
      const L = Math.hypot(nx, nz);
      if (L > 1e-4) { nx /= L; nz /= L; } else { const el = Math.hypot(ex, ez) || 1; nx = ez / el; nz = -ex / el; if (pointInPolygon(bx + nx * 0.01, bz + nz * 0.01, pts)) { nx = -nx; nz = -nz; } }
      p.x = bx + nx * r; p.z = bz + nz * r;
    } else {
      p.x += ((p.x - bx) / d) * (r - d); p.z += ((p.z - bz) / d) * (r - d);
    }
    return true;
  }

  /** Incremented on every clear(): owners of colliders added later (moving cars) re-add theirs. */
  public generation = 0;
  /** Active world owner of the shared physics state (prevents an unmounting world's cleanup from wiping the newly mounted world). */
  public owner: string | null = null;
  public claim(owner: string) {
    this.clear();
    this.owner = owner;
  }
  public clearIfOwner(owner: string) {
    if (this.owner === owner) this.clear();
  }
  public clear() {
    this.generation++;
    this.owner = null;
    this.colliders = [];
    this.groundSampler = null;
    this.cameraFloor = null;
    this.frame = null;
    this.ceilings = [];
    this.grid.clear();
    this.gridColliders = [];
    this.boundsExtensions = [];
    this.dynamics.clear();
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
    if (this.gridColliders.length) { this.withDynamics = false; best = Math.min(best, this.raycastGrid(origin, dir, best)); this.withDynamics = true; }
    return best;
  }

  /** First hit of a ray on a polygon or wall side (2D crossing, then the height at the crossing). */
  private raycastGrid(origin: THREE.Vector3, dir: THREE.Vector3, maxDist: number): number {
    const ex = origin.x + dir.x * maxDist, ez = origin.z + dir.z * maxDist;
    const near = this.gridNear(Math.min(origin.x, ex), Math.min(origin.z, ez), Math.max(origin.x, ex), Math.max(origin.z, ez), this._near);
    let best = maxDist;
    const rx = dir.x * maxDist, rz = dir.z * maxDist;
    const cross = (ax: number, az: number, bx: number, bz: number) => {
      const sx = bx - ax, sz = bz - az, den = rx * sz - rz * sx;
      if (Math.abs(den) < 1e-12) return Infinity;
      const t = ((ax - origin.x) * sz - (az - origin.z) * sx) / den, u = ((ax - origin.x) * rz - (az - origin.z) * rx) / den;
      return t > 0 && t <= 1 && u >= 0 && u <= 1 ? t * maxDist : Infinity;
    };
    for (const c of near) {
      if (c.kind === 'circle') continue; // thin posts and trunks are ignored, like cylinders
      const edges: [number, number, number, number][] = c.kind === 'polygon' ? c.pts.map((q, i) => { const r = c.pts[(i + 1) % c.pts.length]; return [q[0], q[1], r[0], r[1]] as [number, number, number, number]; }) : [[c.a[0], c.a[1], c.b[0], c.b[1]]];
      for (const [ax, az, bx, bz] of edges) {
        const d = cross(ax, az, bx, bz);
        if (d >= best) continue;
        const y = origin.y + dir.y * d;
        if (y >= c.minY && y <= c.maxY) best = d;
      }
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
    for (const c of this.gridNear(lx - radius - 1, lz - radius - 1, lx + radius + 1, lz + radius + 1, this._near)) {
      if (maxY <= c.minY || minY + step >= c.maxY) continue;
      const probe = { x: lx, z: lz };
      if (this.pushOutGrid(c, probe, radius)) return false;
    }
    return true;
  }

  /** Removes colliders whose id starts with the given prefix (dynamic or test colliders). */
  public removeById(prefix: string) {
    this.colliders = this.colliders.filter((c) => !c.id.startsWith(prefix));
    // grid colliders: tombstone (cells keep the index; the slot is skipped)
    for (let i = 0; i < this.gridColliders.length; i++) if (this.gridColliders[i]?.id.startsWith(prefix)) this.gridColliders[i] = null;
    for (const id of [...this.dynamics.keys()]) if (id.startsWith(prefix)) this.dynamics.delete(id);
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
    if (lx >= b.minX - tolerance && lx <= b.maxX + tolerance && lz >= b.minZ - tolerance && lz <= b.maxZ + tolerance) return true;
    return this.boundsExtensions.some((poly) => inConvex(poly, lx, lz, tolerance));
  }

  /**
   * Keep a circle inside the rectangle or one of the extension polygons (local frame). Returns
   * true if it was moved: to the nearest allowed point (rectangle inset by r, or polygon edge).
   */
  private clampToArea(p: { x: number; z: number }, r: number): boolean {
    const b = this.worldBounds;
    const inRect = p.x >= b.minX + r && p.x <= b.maxX - r && p.z >= b.minZ + r && p.z <= b.maxZ - r;
    if (inRect || this.boundsExtensions.some((poly) => inConvex(poly, p.x, p.z, 0))) return false;
    let bx = Math.max(b.minX + r, Math.min(b.maxX - r, p.x)), bz = Math.max(b.minZ + r, Math.min(b.maxZ - r, p.z));
    let bd = Math.hypot(bx - p.x, bz - p.z);
    for (const poly of this.boundsExtensions) {
      for (let i = 0; i < poly.length; i++) {
        const a = poly[i], c = poly[(i + 1) % poly.length];
        const dx = c[0] - a[0], dz = c[1] - a[1], L2 = dx * dx + dz * dz || 1;
        const t = Math.max(0, Math.min(1, ((p.x - a[0]) * dx + (p.z - a[1]) * dz) / L2));
        const qx = a[0] + dx * t, qz = a[1] + dz * t, d = Math.hypot(qx - p.x, qz - p.z);
        if (d < bd) { bd = d; bx = qx; bz = qz; }
      }
    }
    p.x = bx; p.z = bz;
    return true;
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

      // Grid colliders (geographic worlds), same step tolerance and iterations.
      if (this.gridColliders.length || this.dynamics.size) {
        for (const c of this.gridNear(playerPos.x - playerRadius - 1, playerPos.z - playerRadius - 1, playerPos.x + playerRadius + 1, playerPos.z + playerRadius + 1, this._near)) {
          if (playerMaxY <= c.minY || playerMinY + stepHeightTolerance >= c.maxY) continue;
          if (this.pushOutGrid(c, playerPos, playerRadius)) { hasCollided = true; hitLabel = c.label; resolvedThisIter = true; }
        }
      }

      // World outer boundary clamping (rectangle, plus any extension areas)
      if (this.boundsExtensions.length) {
        if (this.clampToArea(playerPos, playerRadius)) hasCollided = true;
      } else {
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
      }

      if (!resolvedThisIter) break;
    }

    return { collided: hasCollided, colliderLabel: hitLabel };
  }

  /**
   * Sample the ground height under (x, z)
   * Handles sidewalks (raised 0.18m) and curbs
   */
  public getPlayerGroundHeight(x: number, z: number, y: number): number {
    const g = this.playerGround?.(x, z, y);
    return g ?? this.getGroundHeight(x, z);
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

if (import.meta.env?.DEV) {
  (window as unknown as { __physics: PhysicsWorld }).__physics = physicsWorld;
}
