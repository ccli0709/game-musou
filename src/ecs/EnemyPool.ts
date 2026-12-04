export const MAX_ENEMIES = 4096;

export const ENEMY_FLAG_ELITE = 1 << 0;
export const ENEMY_FLAG_BOSS = 1 << 1;
export const ENEMY_FLAG_FACING_LEFT = 1 << 2;

export const ENEMY_AI_PURSUE = 0;
export const ENEMY_AI_CHARGER = 1;
export const ENEMY_AI_RANGED = 2;

export interface EnemySpawnParams {
  x: number;
  y: number;
  z?: number;
  hp: number;
  speed: number;
  radius: number;
  knockbackResist?: number;
  typeId: number;
  flags?: number;
  aiKind?: number;
}

/**
 * Dense SoA TypedArray storage for enemies with O(1) Swap-and-Pop removal.
 * Active entities always occupy indices [0, count - 1].
 */
export class EnemyPool {
  public count = 0;

  public readonly x = new Float32Array(MAX_ENEMIES);
  public readonly y = new Float32Array(MAX_ENEMIES);
  public readonly z = new Float32Array(MAX_ENEMIES);

  public readonly vx = new Float32Array(MAX_ENEMIES);
  public readonly vy = new Float32Array(MAX_ENEMIES);
  public readonly vz = new Float32Array(MAX_ENEMIES);

  public readonly hp = new Float32Array(MAX_ENEMIES);
  public readonly maxHp = new Float32Array(MAX_ENEMIES);
  public readonly speed = new Float32Array(MAX_ENEMIES);
  public readonly radius = new Float32Array(MAX_ENEMIES);
  public readonly flashTimer = new Float32Array(MAX_ENEMIES);
  public readonly knockbackResist = new Float32Array(MAX_ENEMIES);
  public readonly animTime = new Float32Array(MAX_ENEMIES);

  public readonly typeId = new Uint16Array(MAX_ENEMIES);
  public readonly flags = new Uint8Array(MAX_ENEMIES);
  public readonly aiKind = new Uint8Array(MAX_ENEMIES);
  public readonly aiState = new Uint8Array(MAX_ENEMIES);
  public readonly aiTimer = new Float32Array(MAX_ENEMIES);
  public readonly chargeDx = new Float32Array(MAX_ENEMIES);
  public readonly chargeDy = new Float32Array(MAX_ENEMIES);

  spawn(params: EnemySpawnParams): number {
    if (this.count >= MAX_ENEMIES) return -1;

    const i = this.count++;
    this.x[i] = params.x;
    this.y[i] = params.y;
    this.z[i] = params.z ?? 0;

    this.vx[i] = 0;
    this.vy[i] = 0;
    this.vz[i] = 0;

    this.hp[i] = params.hp;
    this.maxHp[i] = params.hp;
    this.speed[i] = params.speed;
    this.radius[i] = params.radius;
    this.flashTimer[i] = 0;
    this.knockbackResist[i] = params.knockbackResist ?? 0;
    this.animTime[i] = (i * 0.13) % 1;

    this.typeId[i] = params.typeId;
    this.flags[i] = params.flags ?? 0;
    this.aiKind[i] = params.aiKind ?? ENEMY_AI_PURSUE;
    this.aiState[i] = 0;
    this.aiTimer[i] = (params.aiKind ?? 0) === ENEMY_AI_RANGED ? 1.0 + (i % 10) * 0.12 : 0;
    this.chargeDx[i] = 0;
    this.chargeDy[i] = 0;

    return i;
  }

  /**
   * Removes enemy at index `i` via Swap-and-Pop in O(1).
   */
  removeAt(i: number): void {
    const last = --this.count;
    if (i === last) return;

    this.x[i] = this.x[last];
    this.y[i] = this.y[last];
    this.z[i] = this.z[last];

    this.vx[i] = this.vx[last];
    this.vy[i] = this.vy[last];
    this.vz[i] = this.vz[last];

    this.hp[i] = this.hp[last];
    this.maxHp[i] = this.maxHp[last];
    this.speed[i] = this.speed[last];
    this.radius[i] = this.radius[last];
    this.flashTimer[i] = this.flashTimer[last];
    this.knockbackResist[i] = this.knockbackResist[last];
    this.animTime[i] = this.animTime[last];

    this.typeId[i] = this.typeId[last];
    this.flags[i] = this.flags[last];
    this.aiKind[i] = this.aiKind[last];
    this.aiState[i] = this.aiState[last];
    this.aiTimer[i] = this.aiTimer[last];
    this.chargeDx[i] = this.chargeDx[last];
    this.chargeDy[i] = this.chargeDy[last];
  }

  clear(): void {
    this.count = 0;
  }
}
