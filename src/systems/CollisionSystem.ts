import { PRNG } from '../core/PRNG.ts';
import { DamageTextPool } from '../ecs/DamageTextPool.ts';
import { EnemyPool } from '../ecs/EnemyPool.ts';
import {
  PICKUP_KIND_HEAL,
  PICKUP_KIND_MAGNET,
  PickupPool,
} from '../ecs/PickupPool.ts';
import {
  PROJ_KIND_BOMB,
  PROJ_KIND_EXPLOSION_VFX,
  PROJ_KIND_KNIFE,
  ProjectilePool,
} from '../ecs/ProjectilePool.ts';
import { SpatialHashGrid } from '../spatial/SpatialHashGrid.ts';
import { GRAVITY, PlayerState } from './MovementSystem.ts';

const HIT_QUERY_BUF = new Int32Array(256);
const DEAD_BUF = new Int32Array(256);

function spawnDrop(
  x: number,
  y: number,
  typeId: number,
  pickups: PickupPool,
  prng: PRNG,
): void {
  const roll = prng.next();
  if (roll < 0.004) {
    pickups.spawnSpecial(PICKUP_KIND_MAGNET, x, y, 1);
  } else if (roll < 0.012) {
    pickups.spawnSpecial(PICKUP_KIND_HEAL, x, y, 30);
  } else {
    const xp = typeId === 2 ? 25 : typeId === 1 ? 12 : 10;
    pickups.spawnXp(x, y, xp);
  }
}

function damageEnemy(
  idx: number,
  dmg: number,
  kbX: number,
  kbY: number,
  kbZ: number,
  enemies: EnemyPool,
  texts: DamageTextPool,
): boolean {
  if (enemies.hp[idx] <= 0) return false;
  enemies.hp[idx] -= dmg;
  enemies.flashTimer[idx] = 0.09;

  const resist = 1 - enemies.knockbackResist[idx];
  enemies.vx[idx] += kbX * resist;
  enemies.vy[idx] += kbY * resist;
  if (kbZ > 0) {
    enemies.vz[idx] = Math.max(enemies.vz[idx], kbZ * resist);
  }

  texts.spawn(enemies.x[idx], enemies.y[idx], enemies.z[idx], dmg, kbZ > 0);
  return enemies.hp[idx] <= 0;
}

/**
 * Integrates projectiles, checks SpatialHashGrid hits, triggers Fake-Z knockups,
 * and evaluates player contact damage with i-frames.
 */
export function updateCollisionSystem(
  dt: number,
  player: PlayerState,
  enemies: EnemyPool,
  grid: SpatialHashGrid,
  projectiles: ProjectilePool,
  pickups: PickupPool,
  texts: DamageTextPool,
  prng: PRNG,
): void {
  // 1. Update projectiles & check hits against SpatialHashGrid
  let p = 0;
  while (p < projectiles.count) {
    const kind = projectiles.kind[p];
    projectiles.ttl[p] -= dt;

    if (projectiles.ttl[p] <= 0) {
      projectiles.removeAt(p);
      continue;
    }

    if (kind === PROJ_KIND_EXPLOSION_VFX) {
      p++;
      continue;
    }

    // Integrate motion
    const px = (projectiles.x[p] += projectiles.vx[p] * dt);
    const py = (projectiles.y[p] += projectiles.vy[p] * dt);

    if (kind === PROJ_KIND_BOMB) {
      projectiles.vz[p] -= GRAVITY * dt;
      projectiles.z[p] += projectiles.vz[p] * dt;
      projectiles.rotation[p] += dt * 8;

      if (projectiles.z[p] <= 0) {
        // Detonate AOE with Fake-Z knockup
        const aoe = projectiles.aoeRadius[p];
        const dmg = projectiles.damage[p];
        const hits = grid.queryRadius(px, py, aoe, enemies.x, enemies.y, HIT_QUERY_BUF);
        let deadCount = 0;

        for (let k = 0; k < hits; k++) {
          const eIdx = HIT_QUERY_BUF[k];
          const dx = enemies.x[eIdx] - px;
          const dy = enemies.y[eIdx] - py;
          const dist = Math.hypot(dx, dy) || 1;
          const kbForce = 260;
          const kbZ = 340;
          if (
            damageEnemy(
              eIdx,
              dmg,
              (dx / dist) * kbForce,
              (dy / dist) * kbForce,
              kbZ,
              enemies,
              texts,
            )
          ) {
            DEAD_BUF[deadCount++] = eIdx;
          }
        }

        // Remove dead enemies in descending index order so Swap-and-Pop never invalidates remaining indices
        if (deadCount > 0) {
          for (let a = 1; a < deadCount; a++) {
            const key = DEAD_BUF[a];
            let b = a - 1;
            while (b >= 0 && DEAD_BUF[b] < key) {
              DEAD_BUF[b + 1] = DEAD_BUF[b];
              b--;
            }
            DEAD_BUF[b + 1] = key;
          }
          for (let d = 0; d < deadCount; d++) {
            const deadIdx = DEAD_BUF[d];
            spawnDrop(enemies.x[deadIdx], enemies.y[deadIdx], enemies.typeId[deadIdx], pickups, prng);
            enemies.removeAt(deadIdx);
            player.kills++;
          }
        }

        // Spawn transient explosion VFX
        projectiles.spawn({
          kind: PROJ_KIND_EXPLOSION_VFX,
          x: px,
          y: py,
          z: 0,
          vx: 0,
          vy: 0,
          vz: 0,
          damage: 0,
          radius: aoe,
          ttl: 0.22,
          pierce: 0,
        });

        projectiles.removeAt(p);
        // Rebuild grid only if enemies were removed to keep subsequent knife checks accurate
        if (hits > 0) {
          grid.rebuild(enemies.x, enemies.y, enemies.count);
        }
        continue;
      }

      p++;
      continue;
    }

    if (kind === PROJ_KIND_KNIFE) {
      const pRad = projectiles.radius[p];
      const hits = grid.queryRadius(px, py, pRad + 16, enemies.x, enemies.y, HIT_QUERY_BUF);
      let consumed = false;

      for (let k = 0; k < hits; k++) {
        const eIdx = HIT_QUERY_BUF[k];
        if (eIdx === projectiles.lastHit[p] || enemies.z[eIdx] > 60) continue;

        const dx = enemies.x[eIdx] - px;
        const dy = enemies.y[eIdx] - py;
        const hitDist = pRad + enemies.radius[eIdx];
        if (dx * dx + dy * dy <= hitDist * hitDist) {
          projectiles.lastHit[p] = eIdx;
          const vLen = Math.hypot(projectiles.vx[p], projectiles.vy[p]) || 1;
          const kbForce = 160;
          const killed = damageEnemy(
            eIdx,
            projectiles.damage[p],
            (projectiles.vx[p] / vLen) * kbForce,
            (projectiles.vy[p] / vLen) * kbForce,
            0,
            enemies,
            texts,
          );
          if (killed) {
            spawnDrop(enemies.x[eIdx], enemies.y[eIdx], enemies.typeId[eIdx], pickups, prng);
            enemies.removeAt(eIdx);
            player.kills++;
            grid.rebuild(enemies.x, enemies.y, enemies.count);
          }

          projectiles.pierce[p]--;
          if (projectiles.pierce[p] <= 0) {
            consumed = true;
            break;
          }
        }
      }

      if (consumed) {
        projectiles.removeAt(p);
        continue;
      }
    }

    p++;
  }

  // 2. Player contact damage with i-frames
  if (player.invulnTimer <= 0 && enemies.count > 0) {
    const nearby = grid.queryRadius(
      player.x,
      player.y,
      player.radius + 20,
      enemies.x,
      enemies.y,
      HIT_QUERY_BUF,
    );
    for (let k = 0; k < nearby; k++) {
      const eIdx = HIT_QUERY_BUF[k];
      if (enemies.z[eIdx] > 28) continue;
      const dx = enemies.x[eIdx] - player.x;
      const dy = enemies.y[eIdx] - player.y;
      const minD = player.radius + enemies.radius[eIdx] - 3;
      if (dx * dx + dy * dy <= minD * minD) {
        player.hp = Math.max(0, player.hp - 10);
        player.invulnTimer = 0.45;
        break;
      }
    }
  }
}
