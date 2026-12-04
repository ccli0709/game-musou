import { SoundBank } from '../audio/SoundBank.ts';
import { DifficultyConfig } from '../core/MetaSave.ts';
import { PRNG } from '../core/PRNG.ts';
import { GameContentBundle, StageConfig } from '../data/types.ts';
import {
  ENEMY_AI_CHARGER,
  ENEMY_AI_PURSUE,
  ENEMY_AI_RANGED,
  ENEMY_FLAG_BOSS,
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
  private triggeredBoss = false;
  private nextEndlessBossSec = Infinity;

  reset(): void {
    this.spawnTimer = 0;
    this.bossJumpCd = 4.0;
    this.bossWasAirborne = false;
    this.triggeredBoss = false;
    this.nextEndlessBossSec = Infinity;
  }

  enterEndless(elapsed: number): void {
    this.nextEndlessBossSec = elapsed + 60;
  }

  /**
   * Returns true on the exact tick the stage Boss spawns.
   */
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
    stage: StageConfig,
    difficulty: DifficultyConfig,
    content: GameContentBundle,
    isEndless = false,
    endlessStartSec = 0,
  ): boolean {
    let bossSpawnedNow = false;
    const curve = stage.waveCurve;
    let phase = curve[curve.length - 1];
    for (let i = 0; i < curve.length; i++) {
      if (elapsed >= curve[i].startSec && elapsed < curve[i].endSec) {
        phase = curve[i];
        break;
      }
    }

    const endlessMin = isEndless ? Math.max(0, (elapsed - endlessStartSec) / 60) : 0;
    const endlessHpMult = isEndless ? Math.pow(1.45, endlessMin) : 1;
    const endlessSpdMult = isEndless ? 1 + Math.min(0.8, endlessMin * 0.08) : 1;

    const totalHpScale = stage.hpScale * difficulty.hpMult * endlessHpMult;
    const totalSpdScale = stage.speedScale * difficulty.speedMult * endlessSpdMult;
    const targetCap = isEndless ? Math.min(3400, Math.round(2200 + endlessMin * 250)) : phase.targetCount;
    const batchCap = isEndless ? Math.round(phase.batchSize * (1 + endlessMin * 0.2)) : phase.batchSize;
    const interval = isEndless ? Math.max(0.22, phase.spawnInterval * 0.75) : phase.spawnInterval;

    const minR = Math.max(viewW, viewH) * 0.56;
    const maxR = minR + 240;

    // 1. Regular wave spawning driven by Stage waveCurve (+ Endless scaling)
    this.spawnTimer -= dt;
    if (this.spawnTimer <= 0 && enemies.count < targetCap) {
      this.spawnTimer = interval;
      const toSpawn = Math.min(batchCap, targetCap - enemies.count);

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

        const cfg = content.enemyByTypeIndex[typeId];
        const baseHp = cfg?.baseHp ?? (typeId === 2 ? 80 : typeId === 1 ? 16 : 26);
        const baseSpeed = cfg?.baseSpeed ?? (typeId === 1 ? 145 : typeId === 2 ? 78 : 102);
        const radius = cfg?.radius ?? (typeId === 2 ? 15 : typeId === 1 ? 10 : 12);
        const kbResist = cfg?.knockbackResist ?? (typeId === 2 ? 0.55 : 0);

        let aiKind = ENEMY_AI_PURSUE;
        if (elapsed >= 12) {
          const aiRoll = prng.next();
          if (aiRoll < 0.12) aiKind = ENEMY_AI_CHARGER;
          else if (aiRoll < 0.22) aiKind = ENEMY_AI_RANGED;
        }

        enemies.spawn({
          x: player.x + Math.cos(angle) * dist,
          y: player.y + Math.sin(angle) * dist,
          hp: baseHp * phase.hpMult * totalHpScale,
          speed: baseSpeed * phase.speedMult * totalSpdScale,
          radius,
          knockbackResist: kbResist,
          typeId,
          aiKind,
        });
      }
    }

    // 2. Stage Boss spawn (and periodic Endless Boss every 60s)
    const shouldSpawnEndlessBoss = isEndless && elapsed >= this.nextEndlessBossSec;
    if ((!this.triggeredBoss && elapsed >= stage.bossSpawnSec) || shouldSpawnEndlessBoss) {
      if (!this.triggeredBoss) {
        this.triggeredBoss = true;
        bossSpawnedNow = true;
      }
      if (shouldSpawnEndlessBoss) {
        this.nextEndlessBossSec += 60;
      }
      const bossCfg = content.enemyById[stage.bossId];
      const angle = prng.next() * Math.PI * 2;
      enemies.spawn({
        x: player.x + Math.cos(angle) * (minR + 60),
        y: player.y + Math.sin(angle) * (minR + 60),
        hp: (bossCfg?.baseHp ?? 9500) * totalHpScale,
        speed: (bossCfg?.baseSpeed ?? 112) * totalSpdScale,
        radius: bossCfg?.radius ?? 30,
        knockbackResist: bossCfg?.knockbackResist ?? 0.96,
        typeId: bossCfg?.typeIndex ?? 3,
        flags: ENEMY_FLAG_BOSS,
      });
    }

    // 3. Boss Fake-Z Leap & Slam AI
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
        for (let m = 0; m < 12; m++) {
          if (enemies.count >= MAX_ENEMIES) break;
          const a = (m / 12) * Math.PI * 2;
          enemies.spawn({
            x: bx + Math.cos(a) * 70,
            y: by + Math.sin(a) * 70,
            hp: 35 * totalHpScale,
            speed: 150 * totalSpdScale,
            radius: 11,
            typeId: 1,
          });
        }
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

    return bossSpawnedNow;
  }
}
