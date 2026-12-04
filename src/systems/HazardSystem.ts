import { SoundBank } from '../audio/SoundBank.ts';
import { DMG_SRC_HAZARD } from '../core/GameState.ts';
import { PRNG } from '../core/PRNG.ts';
import {
  isObstacleBlockingMove,
  isObstacleBlockingProj,
  MapConfig,
  MapObstacle,
} from '../data/types.ts';
import { DamageTextPool } from '../ecs/DamageTextPool.ts';
import { EnemyPool } from '../ecs/EnemyPool.ts';
import { PickupPool } from '../ecs/PickupPool.ts';
import { PROJ_KIND_EXPLOSION_VFX, ProjectilePool } from '../ecs/ProjectilePool.ts';
import {
  VFX_BLOOD,
  VFX_FIRE,
  VFX_HEAL,
  VFX_POISON,
  VFX_WIND,
  VfxParticlePool,
} from '../ecs/VfxParticlePool.ts';
import { SpatialHashGrid } from '../spatial/SpatialHashGrid.ts';
import { applyEnemyDamage, CombatFeedback, handleEnemyDeathExternal } from './CollisionSystem.ts';
import { PlayerState } from './MovementSystem.ts';

const MAX_MAP_OBSTACLES = 256;
const HAZARD_QUERY_BUF = new Int32Array(256);
const DEAD_BUF = new Int32Array(256);

export const BARREL_STATE_IDLE = 0;
export const BARREL_STATE_FUSE_LIT = 1;
export const BARREL_STATE_EXPLODING = 2;
export const BARREL_STATE_RESPAWN_WAIT = 3;

export const BARREL_RESPAWN_SEC = 8.0;

export class HazardSystem {
  public readonly barrelState = new Uint8Array(MAX_MAP_OBSTACLES);
  public readonly barrelHp = new Float32Array(MAX_MAP_OBSTACLES);
  public readonly barrelTimer = new Float32Array(MAX_MAP_OBSTACLES);
  public readonly barrelTickTimer = new Float32Array(MAX_MAP_OBSTACLES);

  public playerSpeedMult = 1;
  public playerOnIce = false;
  public playerVelX = 0;
  public playerVelY = 0;

  private playerWindTimer = 0;
  private playerDotTimer = 0;
  private playerVfxTimer = 0;
  private poisonTimer = 0;
  private spikeTimer = 0;
  private lavaTickTimer = 0;
  private lavaAmbientTimer = 0;
  private wasLavaErupting = false;

  loadMap(map: MapConfig): void {
    const len = Math.min(MAX_MAP_OBSTACLES, map.obstacles.length);
    this.barrelState.fill(BARREL_STATE_IDLE);
    this.barrelHp.fill(0);
    this.barrelTimer.fill(0);
    this.barrelTickTimer.fill(0);

    for (let i = 0; i < len; i++) {
      if ((map.obstacles[i].kind ?? 'pillar') === 'barrel') {
        this.barrelState[i] = BARREL_STATE_IDLE;
        this.barrelHp[i] = 60;
      }
    }
    this.playerSpeedMult = 1;
    this.playerOnIce = false;
    this.playerVelX = 0;
    this.playerVelY = 0;
    this.playerWindTimer = 0;
    this.playerDotTimer = 0;
    this.playerVfxTimer = 0;
    this.poisonTimer = 0;
    this.spikeTimer = 0;
    this.lavaTickTimer = 0;
    this.lavaAmbientTimer = 0;
    this.wasLavaErupting = false;
  }

  isSolidMove(idx: number, obs: MapObstacle): boolean {
    if ((obs.kind ?? 'pillar') === 'barrel') {
      const st = this.barrelState[idx];
      return st === BARREL_STATE_IDLE || st === BARREL_STATE_FUSE_LIT;
    }
    return isObstacleBlockingMove(obs);
  }

  isSolidProj(idx: number, obs: MapObstacle): boolean {
    if ((obs.kind ?? 'pillar') === 'barrel') {
      const st = this.barrelState[idx];
      return st === BARREL_STATE_IDLE || st === BARREL_STATE_FUSE_LIT;
    }
    return isObstacleBlockingProj(obs);
  }

  static isLavaErupting(elapsed: number): boolean {
    return elapsed % 4.0 >= 3.0;
  }

  static getLavaChargeRatio(elapsed: number): number {
    const phase = elapsed % 4.0;
    return phase < 3.0 ? phase / 3.0 : 1;
  }

  damageBarrel(
    obsIdx: number,
    dmg: number,
    map: MapConfig,
    _player: PlayerState,
    _enemies: EnemyPool,
    _grid: SpatialHashGrid,
    _projectiles: ProjectilePool,
    _pickups: PickupPool,
    _texts: DamageTextPool,
    _prng: PRNG,
    sound: SoundBank,
    _feedback: CombatFeedback,
    vfx?: VfxParticlePool,
  ): boolean {
    if (obsIdx < 0 || obsIdx >= MAX_MAP_OBSTACLES) return false;
    if (this.barrelState[obsIdx] !== BARREL_STATE_IDLE) return false;

    this.barrelHp[obsIdx] -= dmg;
    if (this.barrelHp[obsIdx] > 0) return false;

    // Ignite fuse!
    const obs = map.obstacles[obsIdx];
    this.barrelState[obsIdx] = BARREL_STATE_FUSE_LIT;
    this.barrelTimer[obsIdx] = 1.2;
    this.barrelTickTimer[obsIdx] = 0;
    sound.play('hit');
    vfx?.emitBurst(VFX_FIRE, obs.x, obs.y, 26, 5);
    return true;
  }

  getEnemySpeedMult(x: number, y: number, map: MapConfig | undefined): number {
    if (!map || map.obstacles.length === 0) return 1;
    let mult = 1;
    const obstacles = map.obstacles;
    for (let i = 0; i < obstacles.length; i++) {
      const obs = obstacles[i];
      const k = obs.kind ?? 'pillar';
      if (k !== 'poison_swamp' && k !== 'ice' && k !== 'wind_boost' && k !== 'pit') continue;
      const dx = x - obs.x;
      const dy = y - obs.y;
      if (dx * dx + dy * dy <= obs.radius * obs.radius) {
        if (k === 'poison_swamp') mult *= 0.7;
        else if (k === 'pit') mult *= 0.3333;
        else if (k === 'ice') mult *= 1.35;
        else if (k === 'wind_boost') mult *= 1.5;
      }
    }
    return mult;
  }

  update(
    dt: number,
    elapsed: number,
    map: MapConfig,
    player: PlayerState,
    enemies: EnemyPool,
    grid: SpatialHashGrid,
    projectiles: ProjectilePool,
    pickups: PickupPool,
    texts: DamageTextPool,
    prng: PRNG,
    sound: SoundBank,
    feedback: CombatFeedback,
    vfx?: VfxParticlePool,
    damageStats?: Float64Array,
  ): boolean {
    const obstacles = map.obstacles;
    if (obstacles.length === 0) {
      this.playerSpeedMult = 1;
      this.playerOnIce = false;
      return false;
    }

    if (this.playerWindTimer > 0) this.playerWindTimer = Math.max(0, this.playerWindTimer - dt);
    if (this.playerDotTimer > 0) this.playerDotTimer = Math.max(0, this.playerDotTimer - dt);
    if (this.playerVfxTimer > 0) this.playerVfxTimer = Math.max(0, this.playerVfxTimer - dt);

    const lavaErupting = HazardSystem.isLavaErupting(elapsed);
    const lavaJustErupted = lavaErupting && !this.wasLavaErupting;
    this.wasLavaErupting = lavaErupting;

    let bossKilled = false;

    // 0. Update ambient Lava mini-eruptions & Barrel 4-stage state machine
    this.lavaAmbientTimer += dt;
    const emitLavaAmbient = this.lavaAmbientTimer >= 0.16;
    if (emitLavaAmbient) this.lavaAmbientTimer = 0;

    let barrelDeadCount = 0;
    const barrelAoe = 165;

    for (let i = 0; i < obstacles.length; i++) {
      const obs = obstacles[i];
      const k = obs.kind ?? 'pillar';

      if (k === 'lava' && vfx && emitLavaAmbient) {
        vfx.emitBurst(
          VFX_FIRE,
          obs.x + (Math.random() - 0.5) * obs.radius * 0.9,
          obs.y + (Math.random() - 0.5) * obs.radius * 0.7,
          2,
          lavaErupting ? 3 : 1,
        );
      }

      if (k !== 'barrel') continue;

      const st = this.barrelState[i];
      if (st === BARREL_STATE_FUSE_LIT) {
        this.barrelTimer[i] -= dt;
        this.barrelTickTimer[i] -= dt;
        if (this.barrelTickTimer[i] <= 0) {
          this.barrelTickTimer[i] = 0.12;
          vfx?.emitBurst(VFX_FIRE, obs.x, obs.y, 28, 2);
        }
        if (this.barrelTimer[i] <= 0) {
          this.barrelState[i] = BARREL_STATE_EXPLODING;
          this.barrelTimer[i] = 1.0; // 1 second sustained heavy explosion
          this.barrelTickTimer[i] = 0;
          sound.play('explosion');
          feedback.shake = Math.min(16, feedback.shake + 10);
        }
      } else if (st === BARREL_STATE_EXPLODING) {
        this.barrelTimer[i] -= dt;
        this.barrelTickTimer[i] -= dt;
        if (this.barrelTickTimer[i] <= 0) {
          this.barrelTickTimer[i] = 0.2;
          projectiles.spawn({
            kind: PROJ_KIND_EXPLOSION_VFX,
            x: obs.x,
            y: obs.y,
            z: 0,
            vx: 0,
            vy: 0,
            vz: 0,
            damage: 0,
            radius: barrelAoe,
            ttl: 0.24,
            pierce: 0,
          });
          vfx?.emitBurst(VFX_FIRE, obs.x, obs.y, 12, 8);

          // Damage enemies inside 165px blast
          if (enemies.count > 0) {
            const hits = grid.queryRadius(
              obs.x,
              obs.y,
              barrelAoe,
              enemies.x,
              enemies.y,
              HAZARD_QUERY_BUF,
            );
            for (let h = 0; h < hits; h++) {
              const eIdx = HAZARD_QUERY_BUF[h];
              const dx = enemies.x[eIdx] - obs.x;
              const dy = enemies.y[eIdx] - obs.y;
              const dist = Math.hypot(dx, dy) || 1;
              if (
                applyEnemyDamage(
                  eIdx,
                  95,
                  (dx / dist) * 260,
                  (dy / dist) * 260,
                  320,
                  enemies,
                  texts,
                  true,
                  damageStats,
                  DMG_SRC_HAZARD,
                )
              ) {
                DEAD_BUF[barrelDeadCount++] = eIdx;
              }
            }
          }

          // Damage player if standing inside blast without i-frames
          if (player.invulnTimer <= 0) {
            const pdx = player.x - obs.x;
            const pdy = player.y - obs.y;
            if (pdx * pdx + pdy * pdy <= barrelAoe * barrelAoe) {
              player.hp = Math.max(0, player.hp - 12);
              player.invulnTimer = 0.4;
              sound.play('playerHit');
              vfx?.emitBurst(VFX_BLOOD, player.x, player.y, player.z, 5);
            }
          }
        }

        if (this.barrelTimer[i] <= 0) {
          this.barrelState[i] = BARREL_STATE_RESPAWN_WAIT;
          this.barrelTimer[i] = BARREL_RESPAWN_SEC;
        }
      } else if (st === BARREL_STATE_RESPAWN_WAIT) {
        this.barrelTimer[i] -= dt;
        if (this.barrelTimer[i] <= 0) {
          this.barrelState[i] = BARREL_STATE_IDLE;
          this.barrelHp[i] = 60;
          vfx?.emitBurst(VFX_WIND, obs.x, obs.y, 10, 4);
        }
      }
    }

    if (barrelDeadCount > 0) {
      if (this.flushDead(barrelDeadCount, enemies, pickups, prng, player)) {
        bossKilled = true;
      }
      grid.rebuild(enemies.x, enemies.y, enemies.count);
    }

    // 1. Evaluate player standing on zones
    let speedMult = this.playerWindTimer > 0 ? 1.6 : 1.0;
    let onIce = false;
    let inPoison = false;
    let inSpikes = false;
    let inLava = false;
    let inHeal = false;
    let inPit = false;
    const isDashing = player.dashTimer > 0;

    for (let i = 0; i < obstacles.length; i++) {
      const obs = obstacles[i];
      const k = obs.kind ?? 'pillar';
      if (k === 'pillar' || k === 'barrel') continue;
      const dx = player.x - obs.x;
      const dy = player.y - obs.y;
      if (dx * dx + dy * dy <= obs.radius * obs.radius) {
        if (k === 'pit') {
          inPit = true;
          speedMult *= 0.3333;
        } else if (k === 'poison_swamp') {
          if (!isDashing) {
            inPoison = true;
            speedMult *= 0.7;
          }
        } else if (k === 'spikes') {
          if (!isDashing) inSpikes = true;
        } else if (k === 'ice') {
          onIce = true;
          speedMult *= 1.35;
        } else if (k === 'lava' && lavaErupting) {
          inLava = true;
        } else if (k === 'heal_zone') {
          inHeal = true;
        } else if (k === 'wind_boost') {
          this.playerWindTimer = 1.5;
          speedMult = Math.max(speedMult, 1.6);
        }
      }
    }

    this.playerSpeedMult = speedMult;
    this.playerOnIce = onIce;

    // Musou passive decay & Pit "forced calm down" cooling effect
    if (inPit && player.musou >= player.maxMusou) {
      player.musou = player.maxMusou * 0.8;
      vfx?.emitBurst(VFX_WIND, player.x, player.y, player.z, 6);
    } else if (player.musou > 0 && player.musou < player.maxMusou) {
      const decayPerSec = 2.5 * (inPit ? 3 : 1);
      player.musou = Math.max(0, player.musou - decayPerSec * dt);
    }

    if (inHeal && player.hp < player.maxHp) {
      player.hp = Math.min(player.maxHp, player.hp + 8 * dt);
    }

    if (vfx && this.playerVfxTimer <= 0) {
      if (inHeal) {
        vfx.emitBurst(VFX_HEAL, player.x, player.y, player.z, 2);
        this.playerVfxTimer = 0.28;
      } else if (inPoison) {
        vfx.emitBurst(VFX_POISON, player.x, player.y, player.z, 2);
        this.playerVfxTimer = 0.25;
      } else if (this.playerWindTimer > 0 || onIce) {
        vfx.emitBurst(VFX_WIND, player.x, player.y, player.z, 1);
        this.playerVfxTimer = 0.16;
      }
    }

    if ((inPoison || inSpikes || inLava) && this.playerDotTimer <= 0) {
      const dmg = inLava ? 12 : inSpikes ? 6 : 4;
      player.hp = Math.max(0, player.hp - dmg);
      this.playerDotTimer = 0.5;
      sound.play('playerHit');
      if (inLava) {
        feedback.shake = Math.min(14, feedback.shake + 5);
        vfx?.emitBurst(VFX_FIRE, player.x, player.y, player.z, 6);
        vfx?.emitBurst(VFX_BLOOD, player.x, player.y, player.z, 4);
      } else if (inSpikes) {
        vfx?.emitBurst(VFX_BLOOD, player.x, player.y, player.z, 5);
      } else if (inPoison) {
        vfx?.emitBurst(VFX_POISON, player.x, player.y, player.z, 3);
      }
    }

    // 2. Periodic enemy hazard ticks via SpatialHashGrid (Zero-GC)
    this.poisonTimer += dt;
    this.spikeTimer += dt;
    this.lavaTickTimer += dt;

    const doPoison = this.poisonTimer >= 0.5;
    if (doPoison) this.poisonTimer = 0;

    const doSpikes = this.spikeTimer >= 0.4;
    if (doSpikes) this.spikeTimer = 0;

    const doLava = lavaErupting && (lavaJustErupted || this.lavaTickTimer >= 0.35);
    if (doLava) this.lavaTickTimer = 0;

    if ((!doPoison && !doSpikes && !doLava) || enemies.count === 0) return bossKilled;

    let deadCount = 0;

    for (let i = 0; i < obstacles.length; i++) {
      const obs = obstacles[i];
      const k = obs.kind ?? 'pillar';
      const trigger =
        (k === 'poison_swamp' && doPoison) ||
        (k === 'spikes' && doSpikes) ||
        (k === 'lava' && doLava);
      if (!trigger) continue;

      const hits = grid.queryRadius(obs.x, obs.y, obs.radius, enemies.x, enemies.y, HAZARD_QUERY_BUF);
      const vfxCap = Math.min(hits, 8);
      for (let h = 0; h < hits; h++) {
        const eIdx = HAZARD_QUERY_BUF[h];
        if (k === 'poison_swamp') {
          if (vfx && h < vfxCap) {
            vfx.emitBurst(VFX_POISON, enemies.x[eIdx], enemies.y[eIdx], enemies.z[eIdx], 1);
          }
          const dmg = 8 + enemies.maxHp[eIdx] * 0.005;
          if (applyEnemyDamage(eIdx, dmg, 0, 0, 0, enemies, texts, false, damageStats, DMG_SRC_HAZARD)) {
            DEAD_BUF[deadCount++] = eIdx;
          }
        } else if (k === 'spikes') {
          if (vfx && h < vfxCap) {
            vfx.emitBurst(VFX_BLOOD, enemies.x[eIdx], enemies.y[eIdx], enemies.z[eIdx], 2);
          }
          const dx = enemies.x[eIdx] - obs.x;
          const dy = enemies.y[eIdx] - obs.y;
          const dist = Math.hypot(dx, dy) || 1;
          if (
            applyEnemyDamage(
              eIdx,
              14,
              (dx / dist) * 90,
              (dy / dist) * 90,
              0,
              enemies,
              texts,
              false,
              damageStats,
              DMG_SRC_HAZARD,
            )
          ) {
            DEAD_BUF[deadCount++] = eIdx;
          }
        } else if (k === 'lava') {
          if (vfx && h < vfxCap) {
            vfx.emitBurst(VFX_FIRE, enemies.x[eIdx], enemies.y[eIdx], enemies.z[eIdx], 2);
          }
          if (applyEnemyDamage(eIdx, 35, 0, 0, 300, enemies, texts, true, damageStats, DMG_SRC_HAZARD)) {
            DEAD_BUF[deadCount++] = eIdx;
          }
        }
      }
    }

    if (deadCount > 0) {
      if (this.flushDead(deadCount, enemies, pickups, prng, player)) {
        bossKilled = true;
      }
      grid.rebuild(enemies.x, enemies.y, enemies.count);
    }

    return bossKilled;
  }

  private flushDead(
    deadCount: number,
    enemies: EnemyPool,
    pickups: PickupPool,
    prng: PRNG,
    player: PlayerState,
  ): boolean {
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
      if (handleEnemyDeathExternal(idx, enemies, pickups, prng, player)) {
        bossKilled = true;
      }
    }
    return bossKilled;
  }
}
