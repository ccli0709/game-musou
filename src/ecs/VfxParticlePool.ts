export const MAX_VFX_PARTICLES = 1024;

export const VFX_POISON = 0;
export const VFX_BLOOD = 1;
export const VFX_HEAL = 2;
export const VFX_WIND = 3;
export const VFX_FIRE = 4;

/**
 * Dense SoA particle pool for status & terrain feedback (poison bubbles, blood, heal crosses, wind, fire).
 */
export class VfxParticlePool {
  public count = 0;

  public readonly kind = new Uint8Array(MAX_VFX_PARTICLES);
  public readonly x = new Float32Array(MAX_VFX_PARTICLES);
  public readonly y = new Float32Array(MAX_VFX_PARTICLES);
  public readonly z = new Float32Array(MAX_VFX_PARTICLES);

  public readonly vx = new Float32Array(MAX_VFX_PARTICLES);
  public readonly vy = new Float32Array(MAX_VFX_PARTICLES);
  public readonly vz = new Float32Array(MAX_VFX_PARTICLES);
  public readonly gravity = new Float32Array(MAX_VFX_PARTICLES);

  public readonly ttl = new Float32Array(MAX_VFX_PARTICLES);
  public readonly maxTtl = new Float32Array(MAX_VFX_PARTICLES);
  public readonly scale = new Float32Array(MAX_VFX_PARTICLES);

  spawn(
    kind: number,
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    gravity: number,
    ttl: number,
    scale = 1,
  ): void {
    if (this.count >= MAX_VFX_PARTICLES) return;
    const i = this.count++;
    this.kind[i] = kind;
    this.x[i] = x;
    this.y[i] = y;
    this.z[i] = z;
    this.vx[i] = vx;
    this.vy[i] = vy;
    this.vz[i] = vz;
    this.gravity[i] = gravity;
    this.ttl[i] = ttl;
    this.maxTtl[i] = ttl;
    this.scale[i] = scale;
  }

  emitBurst(kind: number, x: number, y: number, z: number, amount: number): void {
    for (let k = 0; k < amount; k++) {
      if (this.count >= MAX_VFX_PARTICLES) return;
      const angle = Math.random() * Math.PI * 2;
      if (kind === VFX_BLOOD) {
        const spd = 60 + Math.random() * 110;
        this.spawn(
          VFX_BLOOD,
          x + (Math.random() - 0.5) * 10,
          y + (Math.random() - 0.5) * 8,
          z + 14,
          Math.cos(angle) * spd,
          Math.sin(angle) * spd,
          120 + Math.random() * 140,
          750,
          0.38 + Math.random() * 0.16,
          0.85 + Math.random() * 0.4,
        );
      } else if (kind === VFX_POISON) {
        this.spawn(
          VFX_POISON,
          x + (Math.random() - 0.5) * 20,
          y + (Math.random() - 0.5) * 14,
          z + 8,
          (Math.random() - 0.5) * 22,
          (Math.random() - 0.5) * 14,
          45 + Math.random() * 35,
          -20,
          0.55 + Math.random() * 0.25,
          0.7 + Math.random() * 0.45,
        );
      } else if (kind === VFX_HEAL) {
        this.spawn(
          VFX_HEAL,
          x + (Math.random() - 0.5) * 24,
          y + (Math.random() - 0.5) * 14,
          z + 10,
          0,
          0,
          52 + Math.random() * 28,
          0,
          0.6 + Math.random() * 0.2,
          0.85 + Math.random() * 0.35,
        );
      } else if (kind === VFX_WIND) {
        this.spawn(
          VFX_WIND,
          x + (Math.random() - 0.5) * 22,
          y + (Math.random() - 0.5) * 14,
          z + 10 + Math.random() * 14,
          (Math.random() - 0.5) * 55,
          -20 - Math.random() * 30,
          35,
          0,
          0.32 + Math.random() * 0.15,
          0.9,
        );
      } else {
        const spd = 40 + Math.random() * 80;
        this.spawn(
          VFX_FIRE,
          x + (Math.random() - 0.5) * 16,
          y + (Math.random() - 0.5) * 10,
          z + 8,
          Math.cos(angle) * spd,
          Math.sin(angle) * spd,
          90 + Math.random() * 100,
          260,
          0.42 + Math.random() * 0.2,
          0.9 + Math.random() * 0.4,
        );
      }
    }
  }

  update(dt: number): void {
    let i = 0;
    while (i < this.count) {
      this.ttl[i] -= dt;
      if (this.ttl[i] <= 0) {
        const last = --this.count;
        if (i !== last) {
          this.kind[i] = this.kind[last];
          this.x[i] = this.x[last];
          this.y[i] = this.y[last];
          this.z[i] = this.z[last];
          this.vx[i] = this.vx[last];
          this.vy[i] = this.vy[last];
          this.vz[i] = this.vz[last];
          this.gravity[i] = this.gravity[last];
          this.ttl[i] = this.ttl[last];
          this.maxTtl[i] = this.maxTtl[last];
          this.scale[i] = this.scale[last];
        }
        continue;
      }

      this.x[i] += this.vx[i] * dt;
      this.y[i] += this.vy[i] * dt;
      this.vz[i] -= this.gravity[i] * dt;
      this.z[i] += this.vz[i] * dt;
      if (this.z[i] < 0) {
        this.z[i] = 0;
        this.vz[i] = 0;
        this.vx[i] *= 0.5;
        this.vy[i] *= 0.5;
      }
      i++;
    }
  }

  clear(): void {
    this.count = 0;
  }
}
