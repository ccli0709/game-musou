import { MapConfig } from '../data/types.ts';
import { ENEMY_FLAG_FACING_LEFT, EnemyPool } from '../ecs/EnemyPool.ts';
import { SpatialHashGrid } from '../spatial/SpatialHashGrid.ts';
import { HazardSystem } from './HazardSystem.ts';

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
  map?: MapConfig,
  hazard?: HazardSystem,
): void {
  // 1. Player movement & i-frame tick
  if (player.invulnTimer > 0) {
    player.invulnTimer = Math.max(0, player.invulnTimer - dt);
  }

  const speedMult = hazard?.playerSpeedMult ?? 1;
  const targetVx = moveX * player.speed * speedMult;
  const targetVy = moveY * player.speed * speedMult;

  if (hazard?.playerOnIce) {
    // Low-friction sliding inertia on ice
    const lerp = Math.min(1, dt * 4.5);
    hazard.playerVelX += (targetVx - hazard.playerVelX) * lerp;
    hazard.playerVelY += (targetVy - hazard.playerVelY) * lerp;
    player.x += hazard.playerVelX * dt;
    player.y += hazard.playerVelY * dt;
  } else {
    if (hazard) {
      hazard.playerVelX = targetVx;
      hazard.playerVelY = targetVy;
    }
    if (moveX !== 0 || moveY !== 0) {
      player.x += targetVx * dt;
      player.y += targetVy * dt;
    }
  }

  if (moveX < -0.05) player.facingLeft = true;
  else if (moveX > 0.05) player.facingLeft = false;

  const obstacles = map?.obstacles;
  const obsCount = obstacles ? obstacles.length : 0;
  const bounds = map?.arenaBounds ?? null;

  // Player vs solid obstacles + arena bounds
  if (obsCount > 0 && obstacles) {
    for (let o = 0; o < obsCount; o++) {
      const obs = obstacles[o];
      if (hazard ? !hazard.isSolidMove(o, obs) : false) continue;
      const dx = player.x - obs.x;
      const dy = player.y - obs.y;
      const minD = player.radius + obs.radius;
      const dSq = dx * dx + dy * dy;
      if (dSq < minD * minD) {
        const d = Math.sqrt(dSq) || 0.01;
        player.x = obs.x + (dx / d) * minD;
        player.y = obs.y + (dy / d) * minD;
      }
    }
  }
  if (bounds) {
    const maxW = bounds.halfW - player.radius;
    const maxH = bounds.halfH - player.radius;
    if (player.x < -maxW) player.x = -maxW;
    else if (player.x > maxW) player.x = maxW;
    if (player.y < -maxH) player.y = -maxH;
    else if (player.y > maxH) player.y = maxH;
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
      const spdMult = hazard ? hazard.getEnemySpeedMult(x, y, map) : 1;
      const spd = espeed[i] * spdMult;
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

    // Enemy vs solid obstacles & arena bounds
    if (obsCount > 0 && obstacles) {
      for (let o = 0; o < obsCount; o++) {
        const obs = obstacles[o];
        if (hazard ? !hazard.isSolidMove(o, obs) : false) continue;
        const dx = x - obs.x;
        const dy = y - obs.y;
        const minD = rA + obs.radius;
        const dSq = dx * dx + dy * dy;
        if (dSq < minD * minD) {
          const d = Math.sqrt(dSq) || 0.01;
          x = obs.x + (dx / d) * minD;
          y = obs.y + (dy / d) * minD;
        }
      }
    }
    if (bounds) {
      const maxW = bounds.halfW - rA;
      const maxH = bounds.halfH - rA;
      if (x < -maxW) x = -maxW;
      else if (x > maxW) x = maxW;
      if (y < -maxH) y = -maxH;
      else if (y > maxH) y = maxH;
    }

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
