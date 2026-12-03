import { PassiveId, WeaponId } from '../data/weapons.ts';

export type GamePhase = 'PLAYING' | 'LEVEL_UP' | 'PAUSED' | 'VICTORY' | 'GAME_OVER';

export interface PlayerBuild {
  level: number;
  xp: number;
  nextLevelXp: number;
  pickupRadius: number;
  damageMult: number;
  cooldownMult: number;
  areaMult: number;
  moveSpeedMult: number;
  weapons: Record<WeaponId, number>; // 0=locked, 1..5=normal, 6=EVOLVED
  passives: Record<PassiveId, number>; // 0..5
}

export function createInitialBuild(): PlayerBuild {
  return {
    level: 1,
    xp: 0,
    nextLevelXp: 45,
    pickupRadius: 105,
    damageMult: 1,
    cooldownMult: 1,
    areaMult: 1,
    moveSpeedMult: 1,
    weapons: {
      knife: 1,
      bomb: 0,
      orbit: 0,
      whip: 0,
      lightning: 0,
      boomerang: 0,
    },
    passives: {
      might: 0,
      haste: 0,
      area: 0,
      magnet: 0,
      swift: 0,
      vitality: 0,
    },
  };
}
