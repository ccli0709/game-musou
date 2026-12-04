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

export const DMG_SRC_KNIFE = 0;
export const DMG_SRC_BOMB = 1;
export const DMG_SRC_ORBIT = 2;
export const DMG_SRC_WHIP = 3;
export const DMG_SRC_LIGHTNING = 4;
export const DMG_SRC_BOOMERANG = 5;
export const DMG_SRC_MUSOU = 6;
export const DMG_SRC_HAZARD = 7;
export const DMG_SRC_COUNT = 8;

export const WEAPON_ID_TO_SRC: Record<WeaponId, number> = {
  knife: DMG_SRC_KNIFE,
  bomb: DMG_SRC_BOMB,
  orbit: DMG_SRC_ORBIT,
  whip: DMG_SRC_WHIP,
  lightning: DMG_SRC_LIGHTNING,
  boomerang: DMG_SRC_BOOMERANG,
};

export type AutoUpgradeMode = 'manual' | 'random' | 'smart';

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
  startWeapon: WeaponId;
  autoUpgradeMode: AutoUpgradeMode;
  baseDamageMult: number;
  baseCooldownMult: number;
  baseAreaMult: number;
  baseMoveSpeedMult: number;
  weapons: Record<WeaponId, number>;
  passives: Record<PassiveId, number>;
  damageStats: Float64Array;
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
    startWeapon: char?.startWeapon ?? 'knife',
    autoUpgradeMode: 'manual',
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
    damageStats: new Float64Array(DMG_SRC_COUNT),
  };
}
