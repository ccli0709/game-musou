import { PlayerBuild } from '../core/GameState.ts';
import { PRNG } from '../core/PRNG.ts';
import { PASSIVE_DEFS, PASSIVE_IDS } from '../data/passives.ts';
import { WEAPON_DEFS, WEAPON_IDS } from '../data/weapons.ts';
import { PlayerState } from './MovementSystem.ts';

export interface UpgradeChoice {
  id: string;
  category: 'WEAPON' | 'PASSIVE' | 'EVOLUTION' | 'BONUS';
  title: string;
  levelLabel: string;
  description: string;
  apply: (build: PlayerBuild, player: PlayerState) => void;
}

export function calcNextLevelXp(level: number): number {
  return Math.round(45 + (level - 1) * 32 + Math.pow(level - 1, 1.32) * 10);
}

/**
 * Generates up to 3 upgrade choices supporting 6 weapons, 6 passives, and Evolutions.
 */
export function rollUpgradeChoices(build: PlayerBuild, prng: PRNG): UpgradeChoice[] {
  const evoPool: UpgradeChoice[] = [];
  const normalPool: UpgradeChoice[] = [];

  for (const wId of WEAPON_IDS) {
    const def = WEAPON_DEFS[wId];
    const lv = build.weapons[wId];
    if (lv === 5 && build.passives[def.evoTriggerPassive] >= 1) {
      evoPool.push({
        id: `evo_${wId}`,
        category: 'EVOLUTION',
        title: def.evoName,
        levelLabel: 'EVO ★',
        description: def.evoDesc,
        apply: (b) => {
          b.weapons[wId] = 6;
        },
      });
    } else if (lv < 5) {
      const nextLv = lv + 1;
      normalPool.push({
        id: `w_${wId}`,
        category: 'WEAPON',
        title: def.name,
        levelLabel: nextLv === 1 ? 'NEW!' : `Lv.${nextLv}`,
        description: nextLv === 1 ? def.unlockDesc : def.levelDescs[nextLv - 1],
        apply: (b) => {
          b.weapons[wId] = nextLv;
        },
      });
    }
  }

  for (const pId of PASSIVE_IDS) {
    const def = PASSIVE_DEFS[pId];
    const lv = build.passives[pId];
    if (lv < 5) {
      const nextLv = lv + 1;
      normalPool.push({
        id: `p_${pId}`,
        category: 'PASSIVE',
        title: def.name,
        levelLabel: `Lv.${nextLv}`,
        description: def.desc,
        apply: (b, p) => {
          b.passives[pId] = nextLv;
          if (pId === 'might') b.damageMult = b.baseDamageMult + nextLv * 0.18;
          else if (pId === 'haste') b.cooldownMult = Math.max(0.35, b.baseCooldownMult - nextLv * 0.1);
          else if (pId === 'area') b.areaMult = b.baseAreaMult + nextLv * 0.15;
          else if (pId === 'magnet') b.pickupRadius = Math.round(105 * (1 + nextLv * 0.35));
          else if (pId === 'swift') {
            b.moveSpeedMult = b.baseMoveSpeedMult + nextLv * 0.12;
            p.speed = 240 * b.moveSpeedMult;
          } else if (pId === 'vitality') {
            p.maxHp += 25;
            p.hp = Math.min(p.maxHp, p.hp + 30);
          }
        },
      });
    }
  }

  // Shuffle normalPool
  for (let i = 0; i < normalPool.length; i++) {
    const j = i + Math.floor(prng.next() * (normalPool.length - i));
    const tmp = normalPool[i];
    normalPool[i] = normalPool[j];
    normalPool[j] = tmp;
  }

  const combined = [...evoPool, ...normalPool];
  if (combined.length === 0) {
    return [
      {
        id: 'bonus_heal',
        category: 'BONUS',
        title: '戰場補給',
        levelLabel: 'MAX',
        description: '回復 45 HP 並提升 6% 全傷害',
        apply: (b, p) => {
          b.damageMult += 0.06;
          p.hp = Math.min(p.maxHp, p.hp + 45);
        },
      },
    ];
  }

  return combined.slice(0, 3);
}
