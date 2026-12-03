import {
  PICKUP_KIND_HEAL,
  PICKUP_KIND_MAGNET,
  PICKUP_KIND_XP,
  PickupPool,
} from '../ecs/PickupPool.ts';
import { GRAVITY, PlayerState } from './MovementSystem.ts';

export interface PickupResult {
  xpGained: number;
}

/**
 * Handles Fake-Z drop bounce, magnet attraction within pickupRadius,
 * and player collection.
 */
export function updatePickupSystem(
  dt: number,
  player: PlayerState,
  pickupRadius: number,
  pickups: PickupPool,
): number {
  let xpGained = 0;
  const rSq = pickupRadius * pickupRadius;
  const collectSq = (player.radius + 14) * (player.radius + 14);
  const attractSpeed = 540;

  let i = 0;
  while (i < pickups.count) {
    // Fake-Z bounce on drop
    if (pickups.z[i] > 0 || pickups.vz[i] !== 0) {
      let vz = pickups.vz[i] - GRAVITY * dt;
      let z = pickups.z[i] + vz * dt;
      if (z <= 0) {
        z = 0;
        vz = vz < -80 ? -vz * 0.3 : 0;
      }
      pickups.z[i] = z;
      pickups.vz[i] = vz;
    }

    const dx = player.x - pickups.x[i];
    const dy = player.y - pickups.y[i];
    const dSq = dx * dx + dy * dy;

    if (dSq <= collectSq) {
      const kind = pickups.kind[i];
      if (kind === PICKUP_KIND_XP) {
        xpGained += pickups.value[i];
      } else if (kind === PICKUP_KIND_MAGNET) {
        pickups.magnetizeAllGems();
      } else if (kind === PICKUP_KIND_HEAL) {
        player.hp = Math.min(player.maxHp, player.hp + pickups.value[i]);
      }
      pickups.removeAt(i);
      continue;
    }

    if (!pickups.magnetized[i] && dSq <= rSq) {
      pickups.magnetized[i] = 1;
    }

    if (pickups.magnetized[i]) {
      const dist = Math.sqrt(dSq) || 1;
      pickups.x[i] += (dx / dist) * attractSpeed * dt;
      pickups.y[i] += (dy / dist) * attractSpeed * dt;
    }

    i++;
  }

  return xpGained;
}
