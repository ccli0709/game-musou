export type GamePhase = 'PLAYING' | 'LEVEL_UP' | 'PAUSED' | 'GAME_OVER';

export interface PlayerBuild {
  level: number;
  xp: number;
  nextLevelXp: number;
  pickupRadius: number;
  damageMult: number;
  cooldownMult: number;
  moveSpeedMult: number;
  weapons: {
    knife: number; // Lv 1..5
    bomb: number;  // Lv 0..5
  };
  passives: {
    might: number;   // +15% damage / lv
    haste: number;   // -10% cooldown / lv
    magnet: number;  // +35% pickup radius / lv
    swift: number;   // +12% move speed / lv
    vitality: number;// +25 Max HP & heal / lv
  };
}

export function createInitialBuild(): PlayerBuild {
  return {
    level: 1,
    xp: 0,
    nextLevelXp: 50,
    pickupRadius: 100,
    damageMult: 1,
    cooldownMult: 1,
    moveSpeedMult: 1,
    weapons: {
      knife: 1,
      bomb: 0,
    },
    passives: {
      might: 0,
      haste: 0,
      magnet: 0,
      swift: 0,
      vitality: 0,
    },
  };
}
