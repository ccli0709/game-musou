import { PlayerBuild } from '../core/GameState.ts';
import { PRNG } from '../core/PRNG.ts';
import { EnemyPool } from '../ecs/EnemyPool.ts';
import {
  PROJ_KIND_BOMB,
  PROJ_KIND_KNIFE,
  ProjectilePool,
} from '../ecs/ProjectilePool.ts';
import { SpatialHashGrid } from '../spatial/SpatialHashGrid.ts';
import { GRAVITY, PlayerState } from './MovementSystem.ts';

const QUERY_BUF = new Int32Array(128);

export class WeaponSystem {
  private knifeCooldown = 0;
  private bombCooldown = 0;

  update(
    dt: number,
    player: PlayerState,
    build: PlayerBuild,
    enemies: EnemyPool,
    grid: SpatialHashGrid,
    projectiles: ProjectilePool,
    prng: PRNG,
  ): void {
    this.knifeCooldown -= dt;
    this.bombCooldown -= dt;

    if (enemies.count === 0) return;

    // 1. Auto-target Homing Fan Knives
    const knifeLv = build.weapons.knife;
    if (knifeLv > 0 && this.knifeCooldown <= 0) {
      const baseCd = Math.max(0.18, 0.44 - (knifeLv - 1) * 0.05);
      this.knifeCooldown = baseCd * build.cooldownMult;

      const found = grid.queryRadius(
        player.x,
        player.y,
        520,
        enemies.x,
        enemies.y,
        QUERY_BUF,
      );

      let baseAngle = player.facingLeft ? Math.PI : 0;
      if (found > 0) {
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
        baseAngle = Math.atan2(
          enemies.y[bestIdx] - player.y,
          enemies.x[bestIdx] - player.x,
        );
      }

      const shotCount = 3 + Math.floor(knifeLv / 2) * 2; // 3, 5, 5, 7...
      const halfSpan = (shotCount - 1) * 0.5;
      const spread = 0.12;
      const dmg = (24 + (knifeLv - 1) * 6) * build.damageMult;
      const pierce = knifeLv >= 3 ? 2 : 1;
      const speed = 660;

      for (let s = 0; s < shotCount; s++) {
        const angle = baseAngle + (s - halfSpan) * spread;
        projectiles.spawn({
          kind: PROJ_KIND_KNIFE,
          x: player.x,
          y: player.y,
          z: 14,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          vz: 0,
          damage: dmg,
          radius: 12,
          ttl: 0.9,
          pierce,
          rotation: angle,
        });
      }
    }

    // 2. Fake-Z Lobbed Bomb
    const bombLv = build.weapons.bomb;
    if (bombLv > 0 && this.bombCooldown <= 0) {
      const baseCd = Math.max(0.8, 1.65 - (bombLv - 1) * 0.16);
      this.bombCooldown = baseCd * build.cooldownMult;

      const found = grid.queryRadius(
        player.x,
        player.y,
        440,
        enemies.x,
        enemies.y,
        QUERY_BUF,
      );

      let tx = player.x + (player.facingLeft ? -180 : 180);
      let ty = player.y;
      if (found > 0) {
        const pick = QUERY_BUF[Math.floor(prng.next() * found)];
        tx = enemies.x[pick];
        ty = enemies.y[pick];
      }

      const flightTime = 0.56;
      const startZ = 18;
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
        damage: (45 + (bombLv - 1) * 14) * build.damageMult,
        radius: 14,
        aoeRadius: 115 * (1 + (bombLv - 1) * 0.15),
        ttl: flightTime + 0.1,
        pierce: 1,
      });
    }
  }
}
