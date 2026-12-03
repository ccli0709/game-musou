export const MAX_PICKUPS = 4096;
const MERGE_THRESHOLD = 3500;

export const PICKUP_KIND_XP = 0;
export const PICKUP_KIND_MAGNET = 1;
export const PICKUP_KIND_HEAL = 2;

/**
 * Dense SoA pool for XP gems and drops with Gem Merging overflow protection.
 */
export class PickupPool {
  public count = 0;

  public readonly kind = new Uint8Array(MAX_PICKUPS);
  public readonly tier = new Uint8Array(MAX_PICKUPS);
  public readonly magnetized = new Uint8Array(MAX_PICKUPS);

  public readonly x = new Float32Array(MAX_PICKUPS);
  public readonly y = new Float32Array(MAX_PICKUPS);
  public readonly z = new Float32Array(MAX_PICKUPS);
  public readonly vz = new Float32Array(MAX_PICKUPS);
  public readonly value = new Float32Array(MAX_PICKUPS);

  spawnXp(x: number, y: number, xpValue: number): void {
    // Gem Merging: prevent pool overflow when > 3500 gems exist on ground
    if (this.count >= MERGE_THRESHOLD) {
      let bestIdx = -1;
      let bestDistSq = Infinity;
      const start = Math.max(0, this.count - 64);
      for (let i = start; i < this.count; i++) {
        if (this.kind[i] !== PICKUP_KIND_XP || this.magnetized[i]) continue;
        const dx = this.x[i] - x;
        const dy = this.y[i] - y;
        const dSq = dx * dx + dy * dy;
        if (dSq < bestDistSq) {
          bestDistSq = dSq;
          bestIdx = i;
        }
      }
      if (bestIdx !== -1) {
        const merged = (this.value[bestIdx] += xpValue);
        this.tier[bestIdx] = merged >= 200 ? 2 : merged >= 40 ? 1 : 0;
        return;
      }
    }

    if (this.count >= MAX_PICKUPS) return;

    const i = this.count++;
    this.kind[i] = PICKUP_KIND_XP;
    this.tier[i] = xpValue >= 200 ? 2 : xpValue >= 40 ? 1 : 0;
    this.magnetized[i] = 0;
    this.x[i] = x;
    this.y[i] = y;
    this.z[i] = 6;
    this.vz[i] = 140;
    this.value[i] = xpValue;
  }

  spawnSpecial(kind: number, x: number, y: number, value: number): void {
    if (this.count >= MAX_PICKUPS) return;
    const i = this.count++;
    this.kind[i] = kind;
    this.tier[i] = 0;
    this.magnetized[i] = 0;
    this.x[i] = x;
    this.y[i] = y;
    this.z[i] = 10;
    this.vz[i] = 180;
    this.value[i] = value;
  }

  magnetizeAllGems(): void {
    for (let i = 0; i < this.count; i++) {
      if (this.kind[i] === PICKUP_KIND_XP) {
        this.magnetized[i] = 1;
      }
    }
  }

  removeAt(i: number): void {
    const last = --this.count;
    if (i === last) return;

    this.kind[i] = this.kind[last];
    this.tier[i] = this.tier[last];
    this.magnetized[i] = this.magnetized[last];
    this.x[i] = this.x[last];
    this.y[i] = this.y[last];
    this.z[i] = this.z[last];
    this.vz[i] = this.vz[last];
    this.value[i] = this.value[last];
  }

  clear(): void {
    this.count = 0;
  }
}
