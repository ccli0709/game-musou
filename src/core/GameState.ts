import { PassiveId, WeaponId } from '../data/weapons.ts';
import { MetaSaveData } from './MetaSave.ts';

export type GamePhase =
  | 'LOBBY'
  | 'STORY'
  | 'PLAYING'
  | 'LEVEL_UP'
  | 'PAUSED'
  | 'VICTORY'
  | 'GAME_OVER';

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

export function createInitialBuild(save?: MetaSaveData): PlayerBuild {
  const mightLv = save?.talents.might ?? 0;
  const magnetLv = save?.talents.magnet ?? 0;
  const swiftLv = save?.talents.swift ?? 0;

  return {
    level: 1,
    xp: 0,
    nextLevelXp: 45,
    pickupRadius: Math.round(105 * (1 + magnetLv * 0.15)),
    damageMult: 1 + mightLv * 0.08,
    cooldownMult: 1,
    areaMult: 1,
    moveSpeedMult: 1 + swiftLv * 0.05,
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
