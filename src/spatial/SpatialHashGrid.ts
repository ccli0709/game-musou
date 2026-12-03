import { MAX_ENEMIES } from '../ecs/EnemyPool.ts';

const CELL_SIZE = 64;
const INV_CELL_SIZE = 1 / CELL_SIZE;
const HASH_BUCKETS = 8192;
const HASH_MASK = HASH_BUCKETS - 1;

/**
 * Zero-GC Spatial Hash Grid using flat Int32Array linked lists.
 * Covers infinite world coordinates without boundary restrictions.
 */
export class SpatialHashGrid {
  public readonly bucketHead = new Int32Array(HASH_BUCKETS);
  public readonly nextInBucket = new Int32Array(MAX_ENEMIES);

  constructor() {
    this.bucketHead.fill(-1);
  }

  static hashCell(cx: number, cy: number): number {
    return ((Math.imul(cx, 73856093) ^ Math.imul(cy, 19349663)) >>> 0) & HASH_MASK;
  }

  rebuild(x: Float32Array, y: Float32Array, count: number): void {
    this.bucketHead.fill(-1);
    for (let i = 0; i < count; i++) {
      const cx = Math.floor(x[i] * INV_CELL_SIZE);
      const cy = Math.floor(y[i] * INV_CELL_SIZE);
      const bucket = SpatialHashGrid.hashCell(cx, cy);
      this.nextInBucket[i] = this.bucketHead[bucket];
      this.bucketHead[bucket] = i;
    }
  }

  /**
   * Queries enemy indices around (qx, qy) within radius, writing matches into `outIndices`.
   * Returns the number of matches written (capped at outIndices.length).
   */
  queryRadius(
    qx: number,
    qy: number,
    radius: number,
    ex: Float32Array,
    ey: Float32Array,
    outIndices: Int32Array,
  ): number {
    const minCx = Math.floor((qx - radius) * INV_CELL_SIZE);
    const maxCx = Math.floor((qx + radius) * INV_CELL_SIZE);
    const minCy = Math.floor((qy - radius) * INV_CELL_SIZE);
    const maxCy = Math.floor((qy + radius) * INV_CELL_SIZE);
    const rSq = radius * radius;
    const cap = outIndices.length;

    let found = 0;
    for (let cy = minCy; cy <= maxCy; cy++) {
      for (let cx = minCx; cx <= maxCx; cx++) {
        let idx = this.bucketHead[SpatialHashGrid.hashCell(cx, cy)];
        while (idx !== -1) {
          const dx = ex[idx] - qx;
          const dy = ey[idx] - qy;
          if (dx * dx + dy * dy <= rSq) {
            outIndices[found++] = idx;
            if (found >= cap) return found;
          }
          idx = this.nextInBucket[idx];
        }
      }
    }
    return found;
  }

  get cellSizeInv(): number {
    return INV_CELL_SIZE;
  }
}
