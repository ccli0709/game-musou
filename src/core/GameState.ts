import { CharacterConfig } from '../data/types.ts';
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
  xpMult: number;
  barrelDamageMult: number;
  dashSlash: boolean;
  baseDamageMult: number;
  baseCooldownMult: number;
  baseAreaMult: number;
  baseMoveSpeedMult: number;
  weapons: Record<WeaponId, number>;
  passives: Record<PassiveId, number>;
}

export function createInitialBuild(
  save?: MetaSaveData,
  char?: CharacterConfig,
): PlayerBuild {
  const mightLv = save?.talents.might ?? 0;
  const magnetLv = save?.talents.magnet ?? 0;
  const swiftLv = save?.talents.swift ?? 0;

  const baseDamageMult = 1 + mightLv * 0.08 + (char?.damageBonus ?? 0);
  const baseCooldownMult = Math.max(0.42, 1 - (char?.cooldownBonus ?? 0));
  const baseAreaMult = 1 + (char?.areaBonus ?? 0);
  const baseMoveSpeedMult = 1 + swiftLv * 0.05 + (char?.moveSpeedBonus ?? 0);

  const weapons: Record<WeaponId, number> = {
    knife: 0,
    bomb: 0,
    orbit: 0,
    whip: 0,
    lightning: 0,
    boomerang: 0,
  };
  weapons[char?.startWeapon ?? 'knife'] = 1;

  return {
    level: 1,
    xp: 0,
    nextLevelXp: 45,
    pickupRadius: Math.round(105 * (1 + magnetLv * 0.15)),
    damageMult: baseDamageMult,
    cooldownMult: baseCooldownMult,
    areaMult: baseAreaMult,
    moveSpeedMult: baseMoveSpeedMult,
    xpMult: 1 + (char?.xpBonus ?? 0),
    barrelDamageMult: char?.barrelDamageMult ?? 1,
    dashSlash: char?.dashSlash ?? false,
    baseDamageMult,
    baseCooldownMult,
    baseAreaMult,
    baseMoveSpeedMult,
    weapons,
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
