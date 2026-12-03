import { SoundBank } from '../audio/SoundBank.ts';
import { PRNG } from '../core/PRNG.ts';
import { WAVE_PHASES } from '../data/waves.ts';
import {
  ENEMY_FLAG_BOSS,
  ENEMY_FLAG_ELITE,
  EnemyPool,
  MAX_ENEMIES,
} from '../ecs/EnemyPool.ts';
import { PROJ_KIND_EXPLOSION_VFX, ProjectilePool } from '../ecs/ProjectilePool.ts';
import { CombatFeedback } from './CollisionSystem.ts';
import { PlayerState } from './MovementSystem.ts';

export interface BossHudInfo {
  active: boolean;
  hp: number;
  maxHp: number;
}

export class WaveSpawner {
  private spawnTimer = 0;
  private bossJumpCd = 4.0;
  private bossWasAirborne = false;
  private triggered90 = false;
  private triggered150 = false;
  private triggered210 = false;
  private triggeredBoss = false;

  reset(): void {
    this.spawnTimer = 0;
    this.bossJumpCd = 4.0;
    this.bossWasAirborne = false;
    this.triggered90 = false;
    this.triggered150 = false;
    this.triggered210 = false;
    this.triggeredBoss = false;
  }

  update(
    dt: number,
    elapsed: number,
    viewW: number,
    viewH: number,
    player: PlayerState,
    enemies: EnemyPool,
    projectiles: ProjectilePool,
    prng: PRNG,
    bossInfoOut: BossHudInfo,
    sound: SoundBank,
    feedback: CombatFeedback,
  ): void {
    // 1. Select wave phase
    let phase = WAVE_PHASES[WAVE_PHASES.length - 1];
    for (let i = 0; i < WAVE_PHASES.length; i++) {
      if (elapsed >= WAVE_PHASES[i].startSec && elapsed < WAVE_PHASES[i].endSec) {
        phase = WAVE_PHASES[i];
        break;
      }
    }

    const minR = Math.max(viewW, viewH) * 0.56;
    const maxR = minR + 240;

    // 2. Regular wave trickle/horde spawning
    this.spawnTimer -= dt;
    if (this.spawnTimer <= 0 && enemies.count < phase.targetCount) {
      this.spawnTimer = phase.spawnInterval;
      const toSpawn = Math.min(phase.batchSize, phase.targetCount - enemies.count);

      for (let i = 0; i < toSpawn; i++) {
        if (enemies.count >= MAX_ENEMIES) break;
        const angle = prng.next() * Math.PI * 2;
        const dist = prng.range(minR, maxR);
        const roll = prng.next();
        const typeId =
          roll < phase.weights[0]
            ? 0
            : roll < phase.weights[0] + phase.weights[1]
              ? 1
              : 2;

        const baseHp = typeId === 2 ? 75 : typeId === 1 ? 16 : 26;
        const baseSpeed = typeId === 1 ? 142 : typeId === 2 ? 78 : 102;
        const radius = typeId === 2 ? 15 : typeId === 1 ? 10 : 12;

        enemies.spawn({
          x: player.x + Math.cos(angle) * dist,
          y: player.y + Math.sin(angle) * dist,
          hp: baseHp * phase.hpMult,
          speed: baseSpeed * phase.speedMult,
          radius,
          knockbackResist: typeId === 2 ? 0.55 : 0,
          typeId,
        });
      }
    }

    // 3. Scripted Timeline Events
    if (!this.triggered90 && elapsed >= 90) {
      this.triggered90 = true;
      this.spawnElite(player, minR + 80, 1.5, enemies, prng);
    }

    if (!this.triggered150 && elapsed >= 150) {
      this.triggered150 = true;
      // Ring Siege: 40 fast mobs surrounding player + 2 elites
      this.spawnRing(player, minR + 40, 40, 1, 28, 155, enemies);
      this.spawnElite(player, minR + 80, 2.2, enemies, prng);
      this.spawnElite(player, minR + 80, 2.2, enemies, prng);
    }

    if (!this.triggered210 && elapsed >= 210) {
      this.triggered210 = true;
      this.spawnElite(player, minR + 80, 3.0, enemies, prng);
      this.spawnElite(player, minR + 80, 3.0, enemies, prng);
    }

    if (!this.triggeredBoss && elapsed >= 270) {
      this.triggeredBoss = true;
      const angle = prng.next() * Math.PI * 2;
      enemies.spawn({
        x: player.x + Math.cos(angle) * (minR + 60),
        y: player.y + Math.sin(angle) * (minR + 60),
        hp: 9500,
        speed: 112,
        radius: 30,
        knockbackResist: 0.96,
        typeId: 3,
        flags: ENEMY_FLAG_BOSS,
      });
    }

    // 4. Boss Fake-Z Leap & Slam AI
    bossInfoOut.active = false;
    for (let i = 0; i < enemies.count; i++) {
      if ((enemies.flags[i] & ENEMY_FLAG_BOSS) === 0) continue;

      bossInfoOut.active = true;
      bossInfoOut.hp = Math.max(0, enemies.hp[i]);
      bossInfoOut.maxHp = enemies.maxHp[i];

      const z = enemies.z[i];
      if (z > 4) {
        this.bossWasAirborne = true;
      } else if (this.bossWasAirborne && z <= 0) {
        // Boss slam landing
        this.bossWasAirborne = false;
        sound.play('bossSlam');
        feedback.shake = Math.min(16, feedback.shake + 11);
        const bx = enemies.x[i];
        const by = enemies.y[i];
        projectiles.spawn({
          kind: PROJ_KIND_EXPLOSION_VFX,
          x: bx,
          y: by,
          z: 0,
          vx: 0,
          vy: 0,
          vz: 0,
          damage: 0,
          radius: 175,
          ttl: 0.3,
          pierce: 0,
        });
        // Summon 12 minions around Boss
        this.spawnRing({ ...player, x: bx, y: by }, 70, 12, 1, 35, 150, enemies);
      }

      this.bossJumpCd -= dt;
      if (this.bossJumpCd <= 0 && z <= 0) {
        this.bossJumpCd = 5.2;
        const dx = player.x - enemies.x[i];
        const dy = player.y - enemies.y[i];
        const dist = Math.hypot(dx, dy) || 1;
        enemies.vz[i] = 560;
        enemies.vx[i] = (dx / dist) * 380;
        enemies.vy[i] = (dy / dist) * 380;
      }
      break;
    }
  }

  private spawnElite(
    player: PlayerState,
    dist: number,
    hpScale: number,
    enemies: EnemyPool,
    prng: PRNG,
  ): void {
    const a = prng.next() * Math.PI * 2;
    enemies.spawn({
      x: player.x + Math.cos(a) * dist,
      y: player.y + Math.sin(a) * dist,
      hp: 420 * hpScale,
      speed: 118,
      radius: 22,
      knockbackResist: 0.78,
      typeId: 2,
      flags: ENEMY_FLAG_ELITE,
    });
  }

  private spawnRing(
    center: { x: number; y: number },
    radius: number,
    count: number,
    typeId: number,
    hp: number,
    speed: number,
    enemies: EnemyPool,
  ): void {
    for (let i = 0; i < count; i++) {
      if (enemies.count >= MAX_ENEMIES) break;
      const a = (i / count) * Math.PI * 2;
      enemies.spawn({
        x: center.x + Math.cos(a) * radius,
        y: center.y + Math.sin(a) * radius,
        hp,
        speed,
        radius: 11,
        typeId,
      });
    }
  }
}
