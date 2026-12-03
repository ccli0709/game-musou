import { DifficultyConfig } from '../core/MetaSave.ts';
import { PRNG } from '../core/PRNG.ts';
import { GameContentBundle, GameEventConfig, StageConfig } from '../data/types.ts';
import { ENEMY_FLAG_ELITE, EnemyPool, MAX_ENEMIES } from '../ecs/EnemyPool.ts';
import { PICKUP_KIND_MAGNET, PickupPool } from '../ecs/PickupPool.ts';
import { PlayerState } from './MovementSystem.ts';

/**
 * Evaluates data-driven stage events (ON_TIME / ON_KILLS) and executes
 * battlefield actions (SPAWN_ELITE, RING_SIEGE, DROP_MAGNET).
 */
export class EventRunner {
  private events: GameEventConfig[] = [];
  private triggered: boolean[] = [];

  loadStage(stage: StageConfig, content: GameContentBundle): void {
    this.events = [];
    this.triggered = [];
    for (const id of stage.eventIds) {
      const ev = content.eventById[id];
      if (ev) {
        this.events.push(ev);
        this.triggered.push(false);
      }
    }
  }

  update(
    elapsed: number,
    viewW: number,
    viewH: number,
    player: PlayerState,
    enemies: EnemyPool,
    pickups: PickupPool,
    prng: PRNG,
    stage: StageConfig,
    difficulty: DifficultyConfig,
  ): string | null {
    let firedName: string | null = null;
    const minR = Math.max(viewW, viewH) * 0.56 + 60;
    const hpScale = stage.hpScale * difficulty.hpMult;
    const speedScale = stage.speedScale * difficulty.speedMult;

    for (let i = 0; i < this.events.length; i++) {
      if (this.triggered[i]) continue;
      const ev = this.events[i];
      const cond =
        ev.triggerType === 'ON_TIME'
          ? elapsed >= ev.triggerValue
          : player.kills >= ev.triggerValue;

      if (!cond) continue;
      this.triggered[i] = true;
      firedName = ev.name;

      if (ev.actionType === 'SPAWN_ELITE') {
        const count = ev.payload.count ?? 1;
        const mult = ev.payload.hpScale ?? 1.5;
        for (let k = 0; k < count; k++) {
          this.spawnElite(player, minR, mult * hpScale, speedScale, enemies, prng);
        }
      } else if (ev.actionType === 'RING_SIEGE') {
        const ringCount = ev.payload.ringCount ?? 36;
        const eliteCount = ev.payload.eliteCount ?? 1;
        const mult = ev.payload.hpScale ?? 2.0;
        for (let r = 0; r < ringCount; r++) {
          if (enemies.count >= MAX_ENEMIES) break;
          const a = (r / ringCount) * Math.PI * 2;
          enemies.spawn({
            x: player.x + Math.cos(a) * minR,
            y: player.y + Math.sin(a) * minR,
            hp: 28 * hpScale,
            speed: 155 * speedScale,
            radius: 11,
            typeId: 1,
          });
        }
        for (let k = 0; k < eliteCount; k++) {
          this.spawnElite(player, minR + 30, mult * hpScale, speedScale, enemies, prng);
        }
      } else if (ev.actionType === 'DROP_MAGNET') {
        pickups.spawnSpecial(PICKUP_KIND_MAGNET, player.x + 80, player.y, 1);
      }
    }

    return firedName;
  }

  private spawnElite(
    player: PlayerState,
    dist: number,
    hpScale: number,
    speedScale: number,
    enemies: EnemyPool,
    prng: PRNG,
  ): void {
    const a = prng.next() * Math.PI * 2;
    enemies.spawn({
      x: player.x + Math.cos(a) * dist,
      y: player.y + Math.sin(a) * dist,
      hp: 420 * hpScale,
      speed: 118 * speedScale,
      radius: 22,
      knockbackResist: 0.78,
      typeId: 2,
      flags: ENEMY_FLAG_ELITE,
    });
  }
}
