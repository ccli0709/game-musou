import { SoundBank } from '../audio/SoundBank.ts';
import {
  DMG_SRC_BOMB,
  DMG_SRC_BOOMERANG,
  DMG_SRC_KNIFE,
  DMG_SRC_LIGHTNING,
  DMG_SRC_ORBIT,
  DMG_SRC_WHIP,
  PlayerBuild,
} from '../core/GameState.ts';
import { PRNG } from '../core/PRNG.ts';
import { DamageTextPool } from '../ecs/DamageTextPool.ts';
import { EnemyPool } from '../ecs/EnemyPool.ts';
import { PickupPool } from '../ecs/PickupPool.ts';
import {
  PROJ_KIND_BOMB,
  PROJ_KIND_BOOMERANG,
  PROJ_KIND_KNIFE,
  PROJ_KIND_LIGHTNING_VFX,
  PROJ_KIND_ORBIT,
  PROJ_KIND_SLASH,
  ProjectilePool,
} from '../ecs/ProjectilePool.ts';
import { SpatialHashGrid } from '../spatial/SpatialHashGrid.ts';
import { applyEnemyDamage } from './CollisionSystem.ts';
import { GRAVITY, PlayerState } from './MovementSystem.ts';

const QUERY_BUF = new Int32Array(256);
const LIGHTNING_HIT_BUF = new Int32Array(128);
const DEAD_BUF = new Int32Array(128);

export class WeaponSystem {
  private knifeCd = 0;
  private bombCd = 0;
  private orbitCd = 0;
  private whipCd = 0;
  private lightningCd = 0;
  private boomerangCd = 0;

  private orbitActiveAngle = 0;
  private orbitSpawnedEvo = false;

  reset(): void {
    this.knifeCd = 0;
    this.bombCd = 0;
    this.orbitCd = 0;
    this.whipCd = 0;
    this.lightningCd = 0;
    this.boomerangCd = 0;
    this.orbitActiveAngle = 0;
    this.orbitSpawnedEvo = false;
  }

  update(
    dt: number,
    player: PlayerState,
    build: PlayerBuild,
    enemies: EnemyPool,
    grid: SpatialHashGrid,
    projectiles: ProjectilePool,
    pickups: PickupPool,
    texts: DamageTextPool,
    prng: PRNG,
    sound: SoundBank,
  ): void {
    this.knifeCd -= dt;
    this.bombCd -= dt;
    this.orbitCd -= dt;
    this.whipCd -= dt;
    this.lightningCd -= dt;
    this.boomerangCd -= dt;

    // Update orbiting blades position & rotation directly
    this.updateOrbits(dt, player, build, projectiles);

    if (enemies.count === 0) return;

    // 1. Fan Knives / Phantom Blades (EVO)
    const knifeLv = build.weapons.knife;
    if (knifeLv > 0 && this.knifeCd <= 0) {
      const isEvo = knifeLv >= 6;
      const baseCd = isEvo ? 0.16 : Math.max(0.2, 0.44 - (knifeLv - 1) * 0.055);
      this.knifeCd = baseCd * build.cooldownMult;

      const angle = this.findNearestAngle(player, enemies, grid);
      const shotCount = isEvo ? 9 : 3 + Math.floor(knifeLv / 2) * 2;
      const halfSpan = (shotCount - 1) * 0.5;
      const spread = isEvo ? 0.08 : 0.12;
      const dmg = (isEvo ? 38 : 22 + (knifeLv - 1) * 6) * build.damageMult;
      const pierce = isEvo ? 4 : knifeLv >= 5 ? 3 : knifeLv >= 3 ? 2 : 1;
      const speed = isEvo ? 780 : 660;

      for (let s = 0; s < shotCount; s++) {
        const a = angle + (s - halfSpan) * spread;
        projectiles.spawn({
          kind: PROJ_KIND_KNIFE,
          x: player.x,
          y: player.y,
          z: 14,
          vx: Math.cos(a) * speed,
          vy: Math.sin(a) * speed,
          vz: 0,
          damage: dmg,
          radius: 12 * build.areaMult,
          ttl: 0.9,
          pierce,
          rotation: a,
          sourceId: DMG_SRC_KNIFE,
        });
      }
    }

    // 2. Fake-Z Lobbed Bomb / Doomsday Meteor (EVO)
    const bombLv = build.weapons.bomb;
    if (bombLv > 0 && this.bombCd <= 0) {
      const isEvo = bombLv >= 6;
      const baseCd = isEvo ? 0.95 : Math.max(0.9, 1.65 - (bombLv - 1) * 0.15);
      this.bombCd = baseCd * build.cooldownMult;

      const count = isEvo ? 3 : bombLv >= 3 ? 2 : 1;
      const found = grid.queryRadius(player.x, player.y, 440, enemies.x, enemies.y, QUERY_BUF);

      for (let b = 0; b < count; b++) {
        let tx = player.x + (prng.next() - 0.5) * 320;
        let ty = player.y + (prng.next() - 0.5) * 240;
        if (found > 0) {
          const pick = QUERY_BUF[Math.floor(prng.next() * found)];
          tx = enemies.x[pick] + (b > 0 ? (prng.next() - 0.5) * 80 : 0);
          ty = enemies.y[pick] + (b > 0 ? (prng.next() - 0.5) * 80 : 0);
        }

        const flightTime = 0.55;
        const startZ = 20;
        const vx = (tx - player.x) / flightTime;
        const vy = (ty - player.y) / flightTime;
        const vz = 0.5 * GRAVITY * flightTime - startZ / flightTime;

        projectiles.spawn({
          kind: PROJ_KIND_BOMB,
          x: player.x,
          y: player.y,
          z: startZ,
          vx,
          vy,
          vz,
          damage: (isEvo ? 95 : 44 + (bombLv - 1) * 14) * build.damageMult,
          radius: 14,
          aoeRadius: (isEvo ? 170 : 110 * (1 + (bombLv - 1) * 0.12)) * build.areaMult,
          ttl: flightTime + 0.1,
          pierce: 1,
          sourceId: DMG_SRC_BOMB,
        });
      }
    }

    // 3. Orbiting Blades / Blood Moon Saw (EVO)
    const orbitLv = build.weapons.orbit;
    if (orbitLv > 0) {
      const isEvo = orbitLv >= 6;
      if (isEvo && !this.orbitSpawnedEvo) {
        this.clearOrbits(projectiles);
        this.spawnOrbitRing(player, build, projectiles, 6, 9999, 130, 36);
        this.orbitSpawnedEvo = true;
      } else if (!isEvo && this.orbitCd <= 0) {
        this.orbitCd = Math.max(2.6, 3.8 - (orbitLv - 1) * 0.2) * build.cooldownMult;
        this.clearOrbits(projectiles);
        const bladeCount = orbitLv >= 5 ? 5 : orbitLv >= 4 ? 4 : orbitLv >= 2 ? 3 : 2;
        const orbitR = (orbitLv >= 3 ? 110 : 88) * build.areaMult;
        const dmg = (18 + (orbitLv - 1) * 6) * build.damageMult;
        const dur = 2.2 + (orbitLv >= 4 ? 0.6 : 0);
        this.spawnOrbitRing(player, build, projectiles, bladeCount, dur, orbitR, dmg);
      }
    }

    // 4. Whip / Judgment Whip (EVO)
    const whipLv = build.weapons.whip;
    if (whipLv > 0 && this.whipCd <= 0) {
      const isEvo = whipLv >= 6;
      const baseCd = isEvo ? 0.72 : Math.max(0.75, 1.25 - (whipLv - 1) * 0.1);
      this.whipCd = baseCd * build.cooldownMult;

      const facingDir = player.facingLeft ? -1 : 1;
      const dual = isEvo || whipLv >= 3;
      const rangeScale = (isEvo ? 1.5 : 1 + (whipLv - 1) * 0.12) * build.areaMult;
      const dmg = (isEvo ? 68 : 34 + (whipLv - 1) * 10) * build.damageMult;
      const lifesteal = isEvo ? 1 : 0;

      const dirs = dual ? [facingDir, -facingDir] : [facingDir];
      for (const dir of dirs) {
        const offsetX = dir * 68 * rangeScale;
        projectiles.spawn({
          kind: PROJ_KIND_SLASH,
          x: player.x + offsetX,
          y: player.y,
          z: 16,
          vx: dir * 60,
          vy: 0,
          vz: 0,
          damage: dmg,
          radius: 62 * rangeScale,
          ttl: 0.18,
          pierce: -1,
          rotation: dir < 0 ? Math.PI : 0,
          hitCooldown: 0.25,
          lifesteal,
          sourceId: DMG_SRC_WHIP,
        });
      }
    }

    // 5. Lightning Strike / Nine Heavens Thunder (EVO)
    const lightLv = build.weapons.lightning;
    if (lightLv > 0 && this.lightningCd <= 0) {
      const isEvo = lightLv >= 6;
      const baseCd = isEvo ? 0.85 : Math.max(1.0, 1.85 - (lightLv - 1) * 0.15);
      this.lightningCd = baseCd * build.cooldownMult;

      const strikes = isEvo ? 9 : lightLv >= 5 ? 6 : lightLv >= 4 ? 5 : lightLv >= 2 ? 3 : 2;
      const aoe = (isEvo ? 115 : (lightLv >= 3 ? 85 : 68)) * build.areaMult;
      const dmg = (isEvo ? 75 : 38 + (lightLv - 1) * 11) * build.damageMult;

      const found = grid.queryRadius(player.x, player.y, 460, enemies.x, enemies.y, QUERY_BUF);
      if (found > 0) {
        sound.play('lightning');
        let deadCount = 0;
        for (let s = 0; s < strikes; s++) {
          const pick = QUERY_BUF[Math.floor(prng.next() * found)];
          const tx = enemies.x[pick];
          const ty = enemies.y[pick];

          projectiles.spawn({
            kind: PROJ_KIND_LIGHTNING_VFX,
            x: tx,
            y: ty,
            z: 0,
            vx: 0,
            vy: 0,
            vz: 0,
            damage: 0,
            radius: aoe,
            ttl: 0.22,
            pierce: 0,
          });

          const hits = grid.queryRadius(tx, ty, aoe, enemies.x, enemies.y, LIGHTNING_HIT_BUF);
          for (let h = 0; h < hits; h++) {
            const eIdx = LIGHTNING_HIT_BUF[h];
            if (
              applyEnemyDamage(
                eIdx,
                dmg,
                0,
                0,
                isEvo ? 260 : 180,
                enemies,
                texts,
                true,
                build.damageStats,
                DMG_SRC_LIGHTNING,
              )
            ) {
              DEAD_BUF[deadCount++] = eIdx;
            }
          }
        }

        if (deadCount > 0) {
          // Sort descending and deduplicate before Swap-and-Pop
          DEAD_BUF.subarray(0, deadCount).sort((a, b) => b - a);
          let prev = -1;
          for (let d = 0; d < deadCount; d++) {
            const idx = DEAD_BUF[d];
            if (idx === prev) continue;
            prev = idx;
            const xp = enemies.typeId[idx] === 2 ? 25 : 10;
            pickups.spawnXp(enemies.x[idx], enemies.y[idx], xp);
            enemies.removeAt(idx);
            player.kills++;
            player.musou = Math.min(player.maxMusou, player.musou + 1);
          }
          grid.rebuild(enemies.x, enemies.y, enemies.count);
        }
      }
    }

    // 6. Boomerang Axe / Storm Scythe (EVO)
    const boomLv = build.weapons.boomerang;
    if (boomLv > 0 && this.boomerangCd <= 0) {
      const isEvo = boomLv >= 6;
      const baseCd = isEvo ? 1.0 : Math.max(1.1, 1.9 - (boomLv - 1) * 0.16);
      this.boomerangCd = baseCd * build.cooldownMult;

      const count = isEvo ? 4 : boomLv >= 5 ? 3 : boomLv >= 3 ? 2 : 1;
      const baseAngle = this.findNearestAngle(player, enemies, grid);
      const speed = isEvo ? 580 : 480 + (boomLv - 1) * 25;
      const dmg = (isEvo ? 65 : 32 + (boomLv - 1) * 10) * build.damageMult;
      const rad = (isEvo ? 26 : boomLv >= 4 ? 22 : 17) * build.areaMult;

      for (let i = 0; i < count; i++) {
        const a = baseAngle + (i - (count - 1) * 0.5) * 0.35;
        projectiles.spawn({
          kind: PROJ_KIND_BOOMERANG,
          x: player.x,
          y: player.y,
          z: 14,
          vx: Math.cos(a) * speed,
          vy: Math.sin(a) * speed,
          vz: 0,
          damage: dmg,
          radius: rad,
          aoeRadius: a, // Store launch angle for reverse pull calculation
          ttl: 2.0,
          pierce: -1,
          hitCooldown: 0.25,
          sourceId: DMG_SRC_BOOMERANG,
        });
      }
    }
  }

  private findNearestAngle(
    player: PlayerState,
    enemies: EnemyPool,
    grid: SpatialHashGrid,
  ): number {
    const found = grid.queryRadius(player.x, player.y, 520, enemies.x, enemies.y, QUERY_BUF);
    if (found <= 0) return player.facingLeft ? Math.PI : 0;

    let bestIdx = QUERY_BUF[0];
    let bestDistSq = Infinity;
    for (let k = 0; k < found; k++) {
      const idx = QUERY_BUF[k];
      const dx = enemies.x[idx] - player.x;
      const dy = enemies.y[idx] - player.y;
      const dSq = dx * dx + dy * dy;
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        bestIdx = idx;
      }
    }
    return Math.atan2(enemies.y[bestIdx] - player.y, enemies.x[bestIdx] - player.x);
  }

  private clearOrbits(projectiles: ProjectilePool): void {
    let i = 0;
    while (i < projectiles.count) {
      if (projectiles.kind[i] === PROJ_KIND_ORBIT) {
        projectiles.removeAt(i);
      } else {
        i++;
      }
    }
  }

  private spawnOrbitRing(
    player: PlayerState,
    build: PlayerBuild,
    projectiles: ProjectilePool,
    count: number,
    ttl: number,
    orbitR: number,
    dmg: number,
  ): void {
    for (let k = 0; k < count; k++) {
      const phaseAngle = (k / count) * Math.PI * 2;
      projectiles.spawn({
        kind: PROJ_KIND_ORBIT,
        x: player.x + Math.cos(phaseAngle) * orbitR,
        y: player.y + Math.sin(phaseAngle) * orbitR,
        z: 14,
        vx: 0,
        vy: 0,
        vz: 0,
        damage: dmg * build.damageMult,
        radius: 18 * build.areaMult,
        aoeRadius: orbitR, // orbit radius
        ttl,
        pierce: -1,
        rotation: phaseAngle, // phase offset stored in rotation
        hitCooldown: 0.25,
        sourceId: DMG_SRC_ORBIT,
      });
    }
  }

  private updateOrbits(
    dt: number,
    player: PlayerState,
    build: PlayerBuild,
    projectiles: ProjectilePool,
  ): void {
    const orbitLv = build.weapons.orbit;
    if (orbitLv <= 0) return;

    const spinSpeed = orbitLv >= 6 ? 5.2 : 3.2 + (orbitLv - 1) * 0.35;
    this.orbitActiveAngle += spinSpeed * dt;

    let orbitIdx = 0;
    let totalOrbits = 0;
    for (let i = 0; i < projectiles.count; i++) {
      if (projectiles.kind[i] === PROJ_KIND_ORBIT) totalOrbits++;
    }
    if (totalOrbits === 0) return;

    for (let i = 0; i < projectiles.count; i++) {
      if (projectiles.kind[i] !== PROJ_KIND_ORBIT) continue;
      const r = projectiles.aoeRadius[i];
      const angle = this.orbitActiveAngle + (orbitIdx / totalOrbits) * Math.PI * 2;
      projectiles.x[i] = player.x + Math.cos(angle) * r;
      projectiles.y[i] = player.y + Math.sin(angle) * r;
      projectiles.rotation[i] = angle * 2;
      orbitIdx++;
    }
  }
}
