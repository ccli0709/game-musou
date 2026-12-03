export const MAX_DAMAGE_TEXTS = 512;

/**
 * Dense SoA storage for floating damage numbers.
 * When full, overwrites the oldest entry via ring index to stay Zero-GC.
 */
export class DamageTextPool {
  public count = 0;

  public readonly x = new Float32Array(MAX_DAMAGE_TEXTS);
  public readonly y = new Float32Array(MAX_DAMAGE_TEXTS);
  public readonly z = new Float32Array(MAX_DAMAGE_TEXTS);
  public readonly vz = new Float32Array(MAX_DAMAGE_TEXTS);
  public readonly ttl = new Float32Array(MAX_DAMAGE_TEXTS);
  public readonly maxTtl = new Float32Array(MAX_DAMAGE_TEXTS);
  public readonly value = new Int32Array(MAX_DAMAGE_TEXTS);
  public readonly isCrit = new Uint8Array(MAX_DAMAGE_TEXTS);

  spawn(x: number, y: number, z: number, amount: number, isCrit = false): void {
    let i: number;
    if (this.count < MAX_DAMAGE_TEXTS) {
      i = this.count++;
    } else {
      // Evict index 0 via swap-and-pop style overwrite
      i = 0;
    }

    this.x[i] = x + (((i * 17) % 16) - 8);
    this.y[i] = y;
    this.z[i] = z + 24;
    this.vz[i] = 110;
    this.ttl[i] = 0.55;
    this.maxTtl[i] = 0.55;
    this.value[i] = Math.round(amount);
    this.isCrit[i] = isCrit ? 1 : 0;
  }

  update(dt: number): void {
    let i = 0;
    while (i < this.count) {
      this.ttl[i] -= dt;
      if (this.ttl[i] <= 0) {
        const last = --this.count;
        if (i !== last) {
          this.x[i] = this.x[last];
          this.y[i] = this.y[last];
          this.z[i] = this.z[last];
          this.vz[i] = this.vz[last];
          this.ttl[i] = this.ttl[last];
          this.maxTtl[i] = this.maxTtl[last];
          this.value[i] = this.value[last];
          this.isCrit[i] = this.isCrit[last];
        }
        continue;
      }
      this.z[i] += this.vz[i] * dt;
      this.vz[i] *= 0.9;
      i++;
    }
  }

  clear(): void {
    this.count = 0;
  }
}
