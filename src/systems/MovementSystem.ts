import { ENEMY_FLAG_FACING_LEFT, EnemyPool } from '../ecs/EnemyPool.ts';
import { SpatialHashGrid } from '../spatial/SpatialHashGrid.ts';

export const PERSPECTIVE_Y_SCALE = 0.75;
export const GRAVITY = 1400;
const BOUNCE_THRESHOLD = 90;
const MAX_SEPARATION_SAMPLES = 8;

export interface PlayerState {
  x: number;
  y: number;
  z: number;
  vz: number;
  speed: number;
  radius: number;
  facingLeft: boolean;
  hp: number;
  maxHp: number;
  invulnTimer: number;
  kills: number;
}

/**
 * Updates player movement, enemy pursuit + soft separation via SpatialHashGrid,
 * and Fake-Z gravity/bounce integration. Zero per-frame heap allocations.
 */
export function updateMovementSystem(
  dt: number,
  player: PlayerState,
  moveX: number,
  moveY: number,
  enemies: EnemyPool,
  grid: SpatialHashGrid,
): void {
  // 1. Player movement & i-frame tick
  if (player.invulnTimer > 0) {
    player.invulnTimer = Math.max(0, player.invulnTimer - dt);
  }
  if (moveX !== 0 || moveY !== 0) {
    player.x += moveX * player.speed * dt;
    player.y += moveY * player.speed * dt;
    if (moveX < -0.05) player.facingLeft = true;
    else if (moveX > 0.05) player.facingLeft = false;
  }

  const count = enemies.count;
  if (count === 0) return;

  // 2. Rebuild spatial hash grid for current enemy positions
  grid.rebuild(enemies.x, enemies.y, count);

  const ex = enemies.x;
  const ey = enemies.y;
  const ez = enemies.z;
  const evx = enemies.vx;
  const evy = enemies.vy;
  const evz = enemies.vz;
  const espeed = enemies.speed;
  const eradius = enemies.radius;
  const eflags = enemies.flags;
  const eanim = enemies.animTime;
  const eflash = enemies.flashTimer;

  const invCell = grid.cellSizeInv;
  const bucketHead = grid.bucketHead;
  const nextInBucket = grid.nextInBucket;

  const px = player.x;
  const py = player.y;

  // 3. Enemy pursuit + soft separation + Fake-Z integration
  for (let i = 0; i < count; i++) {
    let x = ex[i];
    let y = ey[i];

    // Pursuit vector toward player
    const toPx = px - x;
    const toPy = py - y;
    const distSq = toPx * toPx + toPy * toPy;

    let moveVx = 0;
    let moveVy = 0;
    if (distSq > 4) {
      const invDist = 1 / Math.sqrt(distSq);
      const spd = espeed[i];
      moveVx = toPx * invDist * spd;
      moveVy = toPy * invDist * spd;

      if (moveVx < -1) eflags[i] |= ENEMY_FLAG_FACING_LEFT;
      else if (moveVx > 1) eflags[i] &= ~ENEMY_FLAG_FACING_LEFT;
    }

    // Soft separation against nearby enemies (3x3 cell neighborhood, capped at K=8)
    const cx = Math.floor(x * invCell);
    const cy = Math.floor(y * invCell);
    const rA = eradius[i];
    let sepX = 0;
    let sepY = 0;
    let samples = 0;

    for (let oy = -1; oy <= 1 && samples < MAX_SEPARATION_SAMPLES; oy++) {
      for (let ox = -1; ox <= 1 && samples < MAX_SEPARATION_SAMPLES; ox++) {
        let j = bucketHead[SpatialHashGrid.hashCell(cx + ox, cy + oy)];
        while (j !== -1 && samples < MAX_SEPARATION_SAMPLES) {
          if (j !== i) {
            const dx = x - ex[j];
            const dy = y - ey[j];
            const minDist = rA + eradius[j];
            const dSq = dx * dx + dy * dy;
            if (dSq < minDist * minDist) {
              if (dSq > 0.0001) {
                const d = Math.sqrt(dSq);
                const push = (minDist - d) / d;
                sepX += dx * push;
                sepY += dy * push;
              } else {
                // Exact overlap jitter
                sepX += ((i & 1) === 0 ? 1 : -1) * 4;
                sepY += ((i & 2) === 0 ? 1 : -1) * 4;
              }
              samples++;
            }
          }
          j = nextInBucket[j];
        }
      }
    }

    // Integrate knockback velocity decay + pursuit + separation
    const kbVx = evx[i];
    const kbVy = evy[i];
    x += (moveVx + kbVx) * dt + sepX * 0.28;
    y += (moveVy + kbVy) * dt + sepY * 0.28;

    evx[i] = kbVx * 0.85;
    evy[i] = kbVy * 0.85;

    ex[i] = x;
    ey[i] = y;

    // Fake-Z gravity & bounce
    if (ez[i] > 0 || evz[i] !== 0) {
      let vz = evz[i] - GRAVITY * dt;
      let z = ez[i] + vz * dt;
      if (z <= 0) {
        z = 0;
        if (vz < -BOUNCE_THRESHOLD) {
          vz = -vz * 0.25;
        } else {
          vz = 0;
        }
      }
      ez[i] = z;
      evz[i] = vz;
    }

    eanim[i] += dt * 4;
    if (eflash[i] > 0) {
      eflash[i] = Math.max(0, eflash[i] - dt);
    }
  }
}
