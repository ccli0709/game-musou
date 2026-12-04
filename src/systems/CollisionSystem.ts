import { SoundBank } from '../audio/SoundBank.ts';
import { DMG_SRC_MUSOU, PlayerBuild } from '../core/GameState.ts';
import { PRNG } from '../core/PRNG.ts';
import { MapConfig, MapObstacle } from '../data/types.ts';
import { DamageTextPool } from '../ecs/DamageTextPool.ts';
import {
  ENEMY_FLAG_BOSS,
  ENEMY_FLAG_ELITE,
  EnemyPool,
} from '../ecs/EnemyPool.ts';
import {
  PICKUP_KIND_HEAL,
  PICKUP_KIND_MAGNET,
  PickupPool,
} from '../ecs/PickupPool.ts';
import {
  PROJ_KIND_BOMB,
  PROJ_KIND_BOOMERANG,
  PROJ_KIND_ENEMY_ORB,
  PROJ_KIND_EXPLOSION_VFX,
  PROJ_KIND_KNIFE,
  PROJ_KIND_LIGHTNING_VFX,
  PROJ_KIND_ORBIT,
  PROJ_KIND_SLASH,
  ProjectilePool,
} from '../ecs/ProjectilePool.ts';
import { VFX_BLOOD, VFX_FIRE, VfxParticlePool } from '../ecs/VfxParticlePool.ts';
import { SpatialHashGrid } from '../spatial/SpatialHashGrid.ts';
import { HazardSystem } from './HazardSystem.ts';
import { GRAVITY, PlayerState } from './MovementSystem.ts';

const HIT_QUERY_BUF = new Int32Array(256);
const DEAD_BUF = new Int32Array(256);

export function applyEnemyDamage(
  idx: number,
  dmg: number,
  kbX: number,
  kbY: number,
  kbZ: number,
  enemies: EnemyPool,
  texts: DamageTextPool,
  isCrit = false,
  damageStats?: Float64Array,
  sourceId?: number,
): boolean {
  if (enemies.hp[idx] <= 0) return false;
  const dealt = Math.min(enemies.hp[idx], dmg);
  if (damageStats && sourceId !== undefined) {
    damageStats[sourceId] += dealt;
  }
  enemies.hp[idx] -= dmg;
  enemies.flashTimer[idx] = 0.09;

  const resist = 1 - enemies.knockbackResist[idx];
  enemies.vx[idx] += kbX * resist;
  enemies.vy[idx] += kbY * resist;
  if (kbZ > 0) {
    enemies.vz[idx] = Math.max(enemies.vz[idx], kbZ * resist);
  }

  texts.spawn(enemies.x[idx], enemies.y[idx], enemies.z[idx], dmg, isCrit || kbZ > 0);
  return enemies.hp[idx] <= 0;
}

export function handleEnemyDeathExternal(
  idx: number,
  enemies: EnemyPool,
  pickups: PickupPool,
  prng: PRNG,
  player: PlayerState,
): boolean {
  return handleEnemyDeath(idx, enemies, pickups, prng, player);
}

function handleEnemyDeath(
  idx: number,
  enemies: EnemyPool,
  pickups: PickupPool,
  prng: PRNG,
  player: PlayerState,
): boolean {
  const flags = enemies.flags[idx];
  const ex = enemies.x[idx];
  const ey = enemies.y[idx];
  const typeId = enemies.typeId[idx];

  const isBoss = (flags & ENEMY_FLAG_BOSS) !== 0;
  const isElite = (flags & ENEMY_FLAG_ELITE) !== 0;

  if (isElite) {
    pickups.spawnXp(ex, ey, 220);
    pickups.spawnSpecial(PICKUP_KIND_MAGNET, ex + 18, ey, 1);
    pickups.spawnSpecial(PICKUP_KIND_HEAL, ex - 18, ey, 35);
  } else {
    const roll = prng.next();
    if (roll < 0.003) {
      pickups.spawnSpecial(PICKUP_KIND_MAGNET, ex, ey, 1);
    } else if (roll < 0.01) {
      pickups.spawnSpecial(PICKUP_KIND_HEAL, ex, ey, 30);
    } else {
      const xp = typeId === 2 ? 28 : typeId === 1 ? 14 : 10;
      pickups.spawnXp(ex, ey, xp);
    }
  }

  enemies.removeAt(idx);
  player.kills++;
  player.musou = Math.min(player.maxMusou, player.musou + 1);
  return isBoss;
}

/**
 * Unleashes Musou Burst: full-screen shockwave, slow-motion, Fake-Z launch, and heavy AOE damage.
 */
export function triggerMusouBurst(
  player: PlayerState,
  build: PlayerBuild,
  enemies: EnemyPool,
  grid: SpatialHashGrid,
  projectiles: ProjectilePool,
  pickups: PickupPool,
  texts: DamageTextPool,
  prng: PRNG,
  sound: SoundBank,
  feedback: CombatFeedback,
  vfx?: VfxParticlePool,
): boolean {
  const damageStats = build.damageStats;
  if (player.musou < player.maxMusou) return false;
  player.musou = 0;
  player.slowMoTimer = 0.42;
  player.invulnTimer = Math.max(player.invulnTimer, 0.8);

  sound.play('bossSlam');
  sound.play('explosion');
  feedback.shake = 16;

  const radius = 540;
  projectiles.spawn({
    kind: PROJ_KIND_EXPLOSION_VFX,
    x: player.x,
    y: player.y,
    z: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    damage: 0,
    radius,
    ttl: 0.4,
    pierce: 0,
  });
  vfx?.emitBurst(VFX_FIRE, player.x, player.y, 16, 24);

  // Character signature weapon frenzy animation!
  const sig = build.startWeapon;
  const sigDmgMult = build.damageMult;
  if (sig === 'whip') {
    // 8-way giant slash waves
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2;
      projectiles.spawn({
        kind: PROJ_KIND_SLASH,
        x: player.x + Math.cos(a) * 90,
        y: player.y + Math.sin(a) * 90,
        z: 18,
        vx: Math.cos(a) * 320,
        vy: Math.sin(a) * 320,
        vz: 0,
        damage: 90 * sigDmgMult,
        radius: 85 * build.areaMult,
        ttl: 0.3,
        pierce: -1,
        rotation: a,
        hitCooldown: 0.3,
        sourceId: DMG_SRC_MUSOU,
      });
    }
  } else if (sig === 'bomb') {
    // 8-way radial carpet bombing
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2;
      const dist = 160 + (k % 2) * 80;
      const flightTime = 0.48;
      projectiles.spawn({
        kind: PROJ_KIND_BOMB,
        x: player.x,
        y: player.y,
        z: 22,
        vx: (Math.cos(a) * dist) / flightTime,
        vy: (Math.sin(a) * dist) / flightTime,
        vz: 0.5 * GRAVITY * flightTime - 22 / flightTime,
        damage: 110 * sigDmgMult,
        radius: 16,
        aoeRadius: 145 * build.areaMult,
        ttl: flightTime + 0.1,
        pierce: 1,
        sourceId: DMG_SRC_MUSOU,
      });
    }
  } else if (sig === 'lightning') {
    // 14 dense lightning pillars encircling the player
    sound.play('lightning');
    for (let k = 0; k < 14; k++) {
      const a = (k / 14) * Math.PI * 2;
      const dist = 100 + (k % 3) * 110;
      projectiles.spawn({
        kind: PROJ_KIND_LIGHTNING_VFX,
        x: player.x + Math.cos(a) * dist,
        y: player.y + Math.sin(a) * dist,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        damage: 0,
        radius: 95,
        ttl: 0.36,
        pierce: 0,
      });
    }
  } else if (sig === 'knife') {
    // 24-way phantom blade nova
    for (let k = 0; k < 24; k++) {
      const a = (k / 24) * Math.PI * 2;
      projectiles.spawn({
        kind: PROJ_KIND_KNIFE,
        x: player.x,
        y: player.y,
        z: 14,
        vx: Math.cos(a) * 760,
        vy: Math.sin(a) * 760,
        vz: 0,
        damage: 75 * sigDmgMult,
        radius: 15 * build.areaMult,
        ttl: 0.85,
        pierce: 5,
        rotation: a,
        sourceId: DMG_SRC_MUSOU,
      });
    }
  } else {
    // Orbit / Boomerang: 12-way giant spinning scythes
    for (let k = 0; k < 12; k++) {
      const a = (k / 12) * Math.PI * 2;
      projectiles.spawn({
        kind: PROJ_KIND_BOOMERANG,
        x: player.x,
        y: player.y,
        z: 14,
        vx: Math.cos(a) * 560,
        vy: Math.sin(a) * 560,
        vz: 0,
        damage: 85 * sigDmgMult,
        radius: 26 * build.areaMult,
        aoeRadius: a,
        ttl: 1.6,
        pierce: -1,
        hitCooldown: 0.2,
        sourceId: DMG_SRC_MUSOU,
      });
    }
  }

  const hits = grid.queryRadius(player.x, player.y, radius, enemies.x, enemies.y, HIT_QUERY_BUF);
  let deadCount = 0;
  for (let k = 0; k < hits; k++) {
    const eIdx = HIT_QUERY_BUF[k];
    const dx = enemies.x[eIdx] - player.x;
    const dy = enemies.y[eIdx] - player.y;
    const dist = Math.hypot(dx, dy) || 1;
    if (
      applyEnemyDamage(
        eIdx,
        320,
        (dx / dist) * 420,
        (dy / dist) * 420,
        480,
        enemies,
        texts,
        true,
        damageStats,
        DMG_SRC_MUSOU,
      )
    ) {
      DEAD_BUF[deadCount++] = eIdx;
    }
  }

  let bossKilled = false;
  if (deadCount > 0) {
    bossKilled = flushDeadBuffer(deadCount, enemies, pickups, prng, player);
    grid.rebuild(enemies.x, enemies.y, enemies.count);
  }
  return bossKilled;
}

function flushDeadBuffer(
  deadCount: number,
  enemies: EnemyPool,
  pickups: PickupPool,
  prng: PRNG,
  player: PlayerState,
): boolean {
  if (deadCount <= 0) return false;
  // Insertion sort descending
  for (let a = 1; a < deadCount; a++) {
    const key = DEAD_BUF[a];
    let b = a - 1;
    while (b >= 0 && DEAD_BUF[b] < key) {
      DEAD_BUF[b + 1] = DEAD_BUF[b];
      b--;
    }
    DEAD_BUF[b + 1] = key;
  }

  let bossKilled = false;
  let prev = -1;
  for (let d = 0; d < deadCount; d++) {
    const idx = DEAD_BUF[d];
    if (idx === prev) continue;
    prev = idx;
    if (handleEnemyDeath(idx, enemies, pickups, prng, player)) {
      bossKilled = true;
    }
  }
  return bossKilled;
}

/**
 * Integrates all 6 weapon projectile types, checks SpatialHashGrid hits,
 * triggers Fake-Z knockups, and evaluates player contact damage.
 * Returns true if the Boss was killed this step.
 */
export interface CombatFeedback {
  shake: number;
}

function findBlockingObstacle(
  px: number,
  py: number,
  pRad: number,
  obstacles: MapObstacle[] | undefined,
  hazard?: HazardSystem,
): number {
  if (!obstacles || obstacles.length === 0) return -1;
  for (let i = 0; i < obstacles.length; i++) {
    const obs = obstacles[i];
    const solid = hazard ? hazard.isSolidProj(i, obs) : obs.blocksProjectiles !== false;
    if (!solid) continue;
    const dx = px - obs.x;
    const dy = py - obs.y;
    const r = pRad + obs.radius;
    if (dx * dx + dy * dy <= r * r) return i;
  }
  return -1;
}

export function updateCollisionSystem(
  dt: number,
  player: PlayerState,
  enemies: EnemyPool,
  grid: SpatialHashGrid,
  projectiles: ProjectilePool,
  pickups: PickupPool,
  texts: DamageTextPool,
  prng: PRNG,
  sound: SoundBank,
  feedback: CombatFeedback,
  map?: MapConfig,
  hazard?: HazardSystem,
  vfx?: VfxParticlePool,
  barrelDmgMult = 1,
  damageStats?: Float64Array,
): boolean {
  const obstacles = map?.obstacles;
  let bossKilled = false;

  let p = 0;
  while (p < projectiles.count) {
    const kind = projectiles.kind[p];
    projectiles.ttl[p] -= dt;

    if (projectiles.ttl[p] <= 0) {
      projectiles.removeAt(p);
      continue;
    }

    if (kind === PROJ_KIND_EXPLOSION_VFX || kind === PROJ_KIND_LIGHTNING_VFX) {
      p++;
      continue;
    }

    // Integrate motion
    if (kind === PROJ_KIND_BOOMERANG) {
      const launchAngle = projectiles.aoeRadius[p];
      const pull = 760;
      projectiles.vx[p] -= Math.cos(launchAngle) * pull * dt;
      projectiles.vy[p] -= Math.sin(launchAngle) * pull * dt;
      projectiles.rotation[p] += dt * 16;
    }

    const px = (projectiles.x[p] += projectiles.vx[p] * dt);
    const py = (projectiles.y[p] += projectiles.vy[p] * dt);

    if (kind === PROJ_KIND_BOMB) {
      projectiles.vz[p] -= GRAVITY * dt;
      projectiles.z[p] += projectiles.vz[p] * dt;
      projectiles.rotation[p] += dt * 8;

      const bombHitObs =
        projectiles.z[p] < 48
          ? findBlockingObstacle(px, py, projectiles.radius[p], obstacles, hazard)
          : -1;
      if (projectiles.z[p] <= 0 || bombHitObs !== -1) {
        if (bombHitObs !== -1 && map && hazard) {
          hazard.damageBarrel(
            bombHitObs,
            projectiles.damage[p] * barrelDmgMult,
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
        }
        const aoe = projectiles.aoeRadius[p];
        const dmg = projectiles.damage[p];
        const srcId = projectiles.sourceId[p];
        const hits = grid.queryRadius(px, py, aoe, enemies.x, enemies.y, HIT_QUERY_BUF);
        let deadCount = 0;

        for (let k = 0; k < hits; k++) {
          const eIdx = HIT_QUERY_BUF[k];
          const dx = enemies.x[eIdx] - px;
          const dy = enemies.y[eIdx] - py;
          const dist = Math.hypot(dx, dy) || 1;
          if (
            applyEnemyDamage(
              eIdx,
              dmg,
              (dx / dist) * 260,
              (dy / dist) * 260,
              340,
              enemies,
              texts,
              true,
              damageStats,
              srcId,
            )
          ) {
            DEAD_BUF[deadCount++] = eIdx;
          }
        }

        if (deadCount > 0) {
          if (flushDeadBuffer(deadCount, enemies, pickups, prng, player)) {
            bossKilled = true;
          }
          grid.rebuild(enemies.x, enemies.y, enemies.count);
        }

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

        sound.play('explosion');
        feedback.shake = Math.min(14, feedback.shake + 4.5);

        projectiles.removeAt(p);
        continue;
      }

      p++;
      continue;
    }

    if (kind === PROJ_KIND_BOOMERANG) {
      const obsHit = findBlockingObstacle(px, py, projectiles.radius[p] * 0.7, obstacles, hazard);
      if (obsHit !== -1) {
        if (map && hazard) {
          hazard.damageBarrel(
            obsHit,
            projectiles.damage[p] * barrelDmgMult,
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
        }
        projectiles.removeAt(p);
        continue;
      }
    }

    // Periodic hit cooldown for piercing/continuous weapons (Orbit, Slash, Boomerang)
    if (kind === PROJ_KIND_ORBIT || kind === PROJ_KIND_SLASH || kind === PROJ_KIND_BOOMERANG) {
      if (kind === PROJ_KIND_SLASH) {
        // Slash deals damage on first frame only
        if (projectiles.lastHit[p] === 1) {
          p++;
          continue;
        }
        projectiles.lastHit[p] = 1;
      } else {
        // Orbit & Boomerang tick every ~0.18s per projectile
        projectiles.hitCooldown[p] -= dt;
        if (projectiles.hitCooldown[p] > 0) {
          p++;
          continue;
        }
        projectiles.hitCooldown[p] = 0.16;
      }

      const pRad = projectiles.radius[p];
      const hits = grid.queryRadius(px, py, pRad + 20, enemies.x, enemies.y, HIT_QUERY_BUF);
      let deadCount = 0;
      let healed = 0;
      const ls = projectiles.lifesteal[p];

      for (let k = 0; k < hits; k++) {
        const eIdx = HIT_QUERY_BUF[k];
        if (enemies.z[eIdx] > 70) continue;
        const dx = enemies.x[eIdx] - px;
        const dy = enemies.y[eIdx] - py;
        const hitDist = pRad + enemies.radius[eIdx];
        if (dx * dx + dy * dy <= hitDist * hitDist) {
          const dist = Math.hypot(dx, dy) || 1;
          const kb = kind === PROJ_KIND_SLASH ? 240 : 140;
          if (
            applyEnemyDamage(
              eIdx,
              projectiles.damage[p],
              (dx / dist) * kb,
              (dy / dist) * kb,
              kind === PROJ_KIND_SLASH ? 120 : 0,
              enemies,
              texts,
              kind === PROJ_KIND_SLASH,
              damageStats,
              projectiles.sourceId[p],
            )
          ) {
            DEAD_BUF[deadCount++] = eIdx;
          }
          if (ls > 0 && healed < 4) {
            player.hp = Math.min(player.maxHp, player.hp + ls);
            healed += ls;
          }
        }
      }

      if (deadCount > 0) {
        if (flushDeadBuffer(deadCount, enemies, pickups, prng, player)) {
          bossKilled = true;
        }
        grid.rebuild(enemies.x, enemies.y, enemies.count);
      }
      if (hits > 0) sound.play('hit');

      p++;
      continue;
    }

    if (kind === PROJ_KIND_ENEMY_ORB) {
      const obsHit = findBlockingObstacle(px, py, projectiles.radius[p] * 0.6, obstacles, hazard);
      if (obsHit !== -1) {
        projectiles.removeAt(p);
        continue;
      }
      if (player.invulnTimer <= 0) {
        const dx = px - player.x;
        const dy = py - player.y;
        const hitR = projectiles.radius[p] + player.radius;
        if (dx * dx + dy * dy <= hitR * hitR) {
          player.hp = Math.max(0, player.hp - projectiles.damage[p]);
          player.invulnTimer = 0.45;
          sound.play('playerHit');
          feedback.shake = Math.min(14, feedback.shake + 6);
          vfx?.emitBurst(VFX_BLOOD, player.x, player.y, player.z, 5);
          projectiles.removeAt(p);
          continue;
        }
      }
      p++;
      continue;
    }

    if (kind === PROJ_KIND_KNIFE) {
      const pRad = projectiles.radius[p];
      const obsHit = findBlockingObstacle(px, py, pRad * 0.6, obstacles, hazard);
      if (obsHit !== -1) {
        if (map && hazard) {
          hazard.damageBarrel(
            obsHit,
            projectiles.damage[p] * barrelDmgMult,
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
        }
        projectiles.removeAt(p);
        continue;
      }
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
          sound.play('hit');
          const vLen = Math.hypot(projectiles.vx[p], projectiles.vy[p]) || 1;
          const killed = applyEnemyDamage(
            eIdx,
            projectiles.damage[p],
            (projectiles.vx[p] / vLen) * 150,
            (projectiles.vy[p] / vLen) * 150,
            0,
            enemies,
            texts,
            false,
            damageStats,
            projectiles.sourceId[p],
          );
          if (killed) {
            if (handleEnemyDeath(eIdx, enemies, pickups, prng, player)) {
              bossKilled = true;
            }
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

  // Player contact damage with i-frames
  if (player.invulnTimer <= 0 && enemies.count > 0) {
    const nearby = grid.queryRadius(
      player.x,
      player.y,
      player.radius + 36,
      enemies.x,
      enemies.y,
      HIT_QUERY_BUF,
    );
    for (let k = 0; k < nearby; k++) {
      const eIdx = HIT_QUERY_BUF[k];
      if (enemies.z[eIdx] > 32) continue;
      const dx = enemies.x[eIdx] - player.x;
      const dy = enemies.y[eIdx] - player.y;
      const minD = player.radius + enemies.radius[eIdx] - 3;
      if (dx * dx + dy * dy <= minD * minD) {
        const isBoss = (enemies.flags[eIdx] & ENEMY_FLAG_BOSS) !== 0;
        const isElite = (enemies.flags[eIdx] & ENEMY_FLAG_ELITE) !== 0;
        player.hp = Math.max(0, player.hp - (isBoss ? 24 : isElite ? 16 : 10));
        player.invulnTimer = 0.45;
        sound.play('playerHit');
        feedback.shake = Math.min(14, feedback.shake + 7);
        vfx?.emitBurst(VFX_BLOOD, player.x, player.y, player.z, 5);
        break;
      }
    }
  }

  return bossKilled;
}
