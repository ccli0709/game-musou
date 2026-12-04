export const MAX_PROJECTILES = 2048;

export const PROJ_KIND_KNIFE = 0;
export const PROJ_KIND_BOMB = 1;
export const PROJ_KIND_EXPLOSION_VFX = 2;
export const PROJ_KIND_ORBIT = 3;
export const PROJ_KIND_SLASH = 4;
export const PROJ_KIND_LIGHTNING_VFX = 5;
export const PROJ_KIND_BOOMERANG = 6;
export const PROJ_KIND_ENEMY_ORB = 7;

export interface ProjectileSpawnParams {
  kind: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  damage: number;
  radius: number;
  aoeRadius?: number;
  ttl: number;
  pierce: number;
  rotation?: number;
  hitCooldown?: number;
  lifesteal?: number;
  isEnemy?: boolean;
  sourceId?: number;
}

/**
 * Dense SoA TypedArray storage for projectiles & transient combat VFX.
 */
export class ProjectilePool {
  public count = 0;

  public readonly kind = new Uint8Array(MAX_PROJECTILES);
  public readonly x = new Float32Array(MAX_PROJECTILES);
  public readonly y = new Float32Array(MAX_PROJECTILES);
  public readonly z = new Float32Array(MAX_PROJECTILES);

  public readonly vx = new Float32Array(MAX_PROJECTILES);
  public readonly vy = new Float32Array(MAX_PROJECTILES);
  public readonly vz = new Float32Array(MAX_PROJECTILES);

  public readonly damage = new Float32Array(MAX_PROJECTILES);
  public readonly radius = new Float32Array(MAX_PROJECTILES);
  public readonly aoeRadius = new Float32Array(MAX_PROJECTILES);
  public readonly ttl = new Float32Array(MAX_PROJECTILES);
  public readonly maxTtl = new Float32Array(MAX_PROJECTILES);
  public readonly rotation = new Float32Array(MAX_PROJECTILES);
  public readonly hitCooldown = new Float32Array(MAX_PROJECTILES);
  public readonly lifesteal = new Float32Array(MAX_PROJECTILES);
  public readonly pierce = new Int16Array(MAX_PROJECTILES);
  public readonly lastHit = new Int32Array(MAX_PROJECTILES);
  public readonly isEnemy = new Uint8Array(MAX_PROJECTILES);
  public readonly sourceId = new Uint8Array(MAX_PROJECTILES);

  spawn(p: ProjectileSpawnParams): number {
    if (this.count >= MAX_PROJECTILES) return -1;

    const i = this.count++;
    this.kind[i] = p.kind;
    this.x[i] = p.x;
    this.y[i] = p.y;
    this.z[i] = p.z;

    this.vx[i] = p.vx;
    this.vy[i] = p.vy;
    this.vz[i] = p.vz;

    this.damage[i] = p.damage;
    this.radius[i] = p.radius;
    this.aoeRadius[i] = p.aoeRadius ?? 0;
    this.ttl[i] = p.ttl;
    this.maxTtl[i] = p.ttl;
    this.rotation[i] = p.rotation ?? 0;
    this.hitCooldown[i] = p.hitCooldown ?? 0;
    this.lifesteal[i] = p.lifesteal ?? 0;
    this.pierce[i] = p.pierce;
    this.lastHit[i] = -1;
    this.isEnemy[i] = p.isEnemy ? 1 : 0;
    this.sourceId[i] = p.sourceId ?? 0;

    return i;
  }

  removeAt(i: number): void {
    const last = --this.count;
    if (i === last) return;

    this.kind[i] = this.kind[last];
    this.x[i] = this.x[last];
    this.y[i] = this.y[last];
    this.z[i] = this.z[last];

    this.vx[i] = this.vx[last];
    this.vy[i] = this.vy[last];
    this.vz[i] = this.vz[last];

    this.damage[i] = this.damage[last];
    this.radius[i] = this.radius[last];
    this.aoeRadius[i] = this.aoeRadius[last];
    this.ttl[i] = this.ttl[last];
    this.maxTtl[i] = this.maxTtl[last];
    this.rotation[i] = this.rotation[last];
    this.hitCooldown[i] = this.hitCooldown[last];
    this.lifesteal[i] = this.lifesteal[last];
    this.pierce[i] = this.pierce[last];
    this.lastHit[i] = this.lastHit[last];
    this.isEnemy[i] = this.isEnemy[last];
    this.sourceId[i] = this.sourceId[last];
  }

  clear(): void {
    this.count = 0;
  }
}
