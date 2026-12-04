import { SoundBank } from '../audio/SoundBank.ts';
import { PRNG } from '../core/PRNG.ts';
import { MapConfig } from '../data/types.ts';
import { DamageTextPool } from '../ecs/DamageTextPool.ts';
import {
  ENEMY_AI_CHARGER,
  ENEMY_AI_RANGED,
  ENEMY_FLAG_FACING_LEFT,
  EnemyPool,
} from '../ecs/EnemyPool.ts';
import { PickupPool } from '../ecs/PickupPool.ts';
import { PROJ_KIND_ENEMY_ORB, ProjectilePool } from '../ecs/ProjectilePool.ts';
import { VFX_WIND, VfxParticlePool } from '../ecs/VfxParticlePool.ts';
import { SpatialHashGrid } from '../spatial/SpatialHashGrid.ts';
import { CombatFeedback } from './CollisionSystem.ts';
import { HazardSystem } from './HazardSystem.ts';

export const PERSPECTIVE_Y_SCALE = 0.75;
export const GRAVITY = 1400;
const BOUNCE_THRESHOLD = 90;
const MAX_SEPARATION_SAMPLES = 8;
const DASH_HIT_BUF = new Int32Array(64);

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
  dashTimer: number;
  dashCooldown: number;
  dashDx: number;
  dashDy: number;
  musou: number;
  maxMusou: number;
  slowMoTimer: number;
  tint: number;
}

export interface MovementContext {
  map?: MapConfig;
  hazard?: HazardSystem;
  projectiles?: ProjectilePool;
  enemies?: EnemyPool;
  pickups?: PickupPool;
  texts?: DamageTextPool;
  prng?: PRNG;
  sound?: SoundBank;
  feedback?: CombatFeedback;
  vfx?: VfxParticlePool;
  grid?: SpatialHashGrid;
}

/**
 * Updates player movement (including Dash & Ice inertia), enemy pursuit,
 * Charger & Ranged AI behaviors, soft separation, and Fake-Z integration.
 */
export function updateMovementSystem(
  dt: number,
  player: PlayerState,
  moveX: number,
  moveY: number,
  enemies: EnemyPool,
  grid: SpatialHashGrid,
  ctx: MovementContext = {},
): void {
  const { map, hazard, projectiles, pickups, texts, prng, sound, feedback, vfx } = ctx;

  // 1. Player timers & Dash movement
  if (player.invulnTimer > 0) {
    player.invulnTimer = Math.max(0, player.invulnTimer - dt);
  }
  if (player.dashCooldown > 0) {
    player.dashCooldown = Math.max(0, player.dashCooldown - dt);
  }

  if (player.dashTimer > 0) {
    player.dashTimer = Math.max(0, player.dashTimer - dt);
    const dashSpeed = 760;
    player.x += player.dashDx * dashSpeed * dt;
    player.y += player.dashDy * dashSpeed * dt;
    vfx?.emitBurst(VFX_WIND, player.x, player.y, player.z, 1);
  } else {
    const speedMult = hazard?.playerSpeedMult ?? 1;
    const targetVx = moveX * player.speed * speedMult;
    const targetVy = moveY * player.speed * speedMult;

    if (hazard?.playerOnIce) {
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

  // Dash knockback against nearby enemies
  if (player.dashTimer > 0) {
    const hits = grid.queryRadius(
      player.x,
      player.y,
      player.radius + 32,
      enemies.x,
      enemies.y,
      DASH_HIT_BUF,
    );
    for (let k = 0; k < hits; k++) {
      const eIdx = DASH_HIT_BUF[k];
      const resist = 1 - enemies.knockbackResist[eIdx];
      if (resist <= 0.08) continue;
      const dx = enemies.x[eIdx] - player.x;
      const dy = enemies.y[eIdx] - player.y;
      const d = Math.hypot(dx, dy) || 1;
      enemies.vx[eIdx] += (dx / d) * 340 * resist;
      enemies.vy[eIdx] += (dy / d) * 340 * resist;
      enemies.vz[eIdx] = Math.max(enemies.vz[eIdx], 180 * resist);
    }
  }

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
  const eAiKind = enemies.aiKind;
  const eAiState = enemies.aiState;
  const eAiTimer = enemies.aiTimer;
  const eChargeDx = enemies.chargeDx;
  const eChargeDy = enemies.chargeDy;

  const invCell = grid.cellSizeInv;
  const bucketHead = grid.bucketHead;
  const nextInBucket = grid.nextInBucket;

  const px = player.x;
  const py = player.y;

  // 3. Enemy AI + pursuit + soft separation + obstacle interaction + Fake-Z
  for (let i = 0; i < count; i++) {
    let x = ex[i];
    let y = ey[i];

    const toPx = px - x;
    const toPy = py - y;
    const distSq = toPx * toPx + toPy * toPy;
    const dist = distSq > 4 ? Math.sqrt(distSq) : 2;
    const nx = toPx / dist;
    const ny = toPy / dist;

    let moveVx = 0;
    let moveVy = 0;
    const aiKind = eAiKind[i];

    if (aiKind === ENEMY_AI_CHARGER) {
      const state = eAiState[i];
      if (eAiTimer[i] > 0) eAiTimer[i] -= dt;

      if (state === 0) {
        // Pursue until <= 260px
        const spdMult = hazard ? hazard.getEnemySpeedMult(x, y, map) : 1;
        moveVx = nx * espeed[i] * spdMult;
        moveVy = ny * espeed[i] * spdMult;
        if (dist <= 260 && eAiTimer[i] <= 0) {
          eAiState[i] = 1; // Charge telegraph
          eAiTimer[i] = 0.8;
          eChargeDx[i] = nx;
          eChargeDy[i] = ny;
        }
      } else if (state === 1) {
        // Charging telegraph (stand still)
        if (eAiTimer[i] <= 0) {
          eAiState[i] = 2; // Dash!
          eAiTimer[i] = 0.48;
        }
      } else if (state === 2) {
        // High-speed linear charge
        moveVx = eChargeDx[i] * 440;
        moveVy = eChargeDy[i] * 440;
        if (eAiTimer[i] <= 0) {
          eAiState[i] = 0;
          eAiTimer[i] = 2.2;
        }
      } else {
        // Stunned after hitting pillar
        if (eAiTimer[i] <= 0) {
          eAiState[i] = 0;
          eAiTimer[i] = 1.5;
        }
      }
    } else if (aiKind === ENEMY_AI_RANGED) {
      const spdMult = hazard ? hazard.getEnemySpeedMult(x, y, map) : 1;
      if (dist > 340) {
        moveVx = nx * espeed[i] * spdMult;
        moveVy = ny * espeed[i] * spdMult;
      } else if (dist < 210) {
        moveVx = -nx * espeed[i] * 0.65 * spdMult;
        moveVy = -ny * espeed[i] * 0.65 * spdMult;
      }

      eAiTimer[i] -= dt;
      if (eAiTimer[i] <= 0 && dist <= 460 && projectiles) {
        eAiTimer[i] = 2.4;
        const orbSpd = 225;
        projectiles.spawn({
          kind: PROJ_KIND_ENEMY_ORB,
          x,
          y,
          z: 14,
          vx: nx * orbSpd,
          vy: ny * orbSpd,
          vz: 0,
          damage: 12,
          radius: 9,
          ttl: 3.4,
          pierce: 1,
          isEnemy: true,
        });
      }
    } else {
      // Standard pursuit
      if (distSq > 4) {
        const spdMult = hazard ? hazard.getEnemySpeedMult(x, y, map) : 1;
        const spd = espeed[i] * spdMult;
        moveVx = nx * spd;
        moveVy = ny * spd;
      }
    }

    if (moveVx < -1) eflags[i] |= ENEMY_FLAG_FACING_LEFT;
    else if (moveVx > 1) eflags[i] &= ~ENEMY_FLAG_FACING_LEFT;

    // Soft separation (skip during charger dash for unstoppable feel)
    let sepX = 0;
    let sepY = 0;
    if (!(aiKind === ENEMY_AI_CHARGER && eAiState[i] === 2)) {
      const cx = Math.floor(x * invCell);
      const cy = Math.floor(y * invCell);
      const rA = eradius[i];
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
    }

    const kbVx = evx[i];
    const kbVy = evy[i];
    x += (moveVx + kbVx) * dt + sepX * 0.28;
    y += (moveVy + kbVy) * dt + sepY * 0.28;

    evx[i] = kbVx * 0.85;
    evy[i] = kbVy * 0.85;

    // Enemy vs solid obstacles & Charger pillar stun / barrel detonation
    if (obsCount > 0 && obstacles) {
      const rA = eradius[i];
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

          if (aiKind === ENEMY_AI_CHARGER && eAiState[i] === 2) {
            if ((obs.kind ?? 'pillar') === 'barrel' && map && hazard && projectiles && pickups && texts && prng && sound && feedback) {
              hazard.damageBarrel(
                o,
                999,
                map,
                player,
                enemies,
                grid,
                projectiles,
                pickups,
                texts,
                prng,
                sound,
                feedback,
                vfx,
              );
            } else if ((obs.kind ?? 'pillar') === 'pillar') {
              // Stun Charger when slamming into a pillar!
              eAiState[i] = 3;
              eAiTimer[i] = 1.6;
              eflash[i] = 0.25;
              evx[i] = (dx / d) * 180;
              evy[i] = (dy / d) * 180;
            }
          }
        }
      }
    }

    if (bounds) {
      const rA = eradius[i];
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
