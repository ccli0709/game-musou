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
  currentLevel: number;
  isSignatureRelated: boolean;
  apply: (build: PlayerBuild, player: PlayerState) => void;
}

/**
 * Early game (Lv 1..6) stays fast to establish builds;
 * Mid-to-late game scales steeply to prevent soul/XP snowballing.
 */
export function calcNextLevelXp(level: number): number {
  if (level <= 6) {
    return 45 + (level - 1) * 38;
  }
  const over = level - 6;
  return Math.round(235 + over * 88 + Math.pow(over, 1.88) * 26);
}

/**
 * Generates up to 3 upgrade choices supporting 6 weapons, 6 passives, and Evolutions.
 */
export function rollUpgradeChoices(build: PlayerBuild, prng: PRNG): UpgradeChoice[] {
  const evoPool: UpgradeChoice[] = [];
  const normalPool: UpgradeChoice[] = [];
  const sigWeapon = build.startWeapon;
  const sigPassive = WEAPON_DEFS[sigWeapon]?.evoTriggerPassive;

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
        currentLevel: lv,
        isSignatureRelated: wId === sigWeapon,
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
        currentLevel: lv,
        isSignatureRelated: wId === sigWeapon,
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
        currentLevel: lv,
        isSignatureRelated: pId === sigPassive,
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

  // Fisher-Yates shuffle on normalPool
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
        currentLevel: 99,
        isSignatureRelated: false,
        apply: (b, p) => {
          b.damageMult += 0.06;
          p.hp = Math.min(p.maxHp, p.hp + 45);
        },
      },
    ];
  }

  return combined.slice(0, 3);
}

/**
 * Picks one upgrade automatically according to the selected autoUpgradeMode.
 */
export function pickAutoUpgrade(
  choices: UpgradeChoice[],
  mode: 'random' | 'smart',
  prng: PRNG,
): UpgradeChoice {
  if (mode === 'random' || choices.length <= 1) {
    return choices[Math.floor(prng.next() * choices.length)];
  }

  // Smart mode:
  // 1) Signature weapon / signature evolution / signature passive first
  const sigCandidates = choices.filter((c) => c.isSignatureRelated);
  if (sigCandidates.length > 0) {
    // Prefer signature EVOLUTION > signature WEAPON > signature PASSIVE
    sigCandidates.sort((a, b) => {
      const rank = (c: UpgradeChoice) =>
        c.category === 'EVOLUTION' ? 0 : c.category === 'WEAPON' ? 1 : 2;
      return rank(a) - rank(b);
    });
    return sigCandidates[0];
  }

  // 2) Otherwise pick the lowest currentLevel item among the offered choices
  let best = choices[0];
  for (let i = 1; i < choices.length; i++) {
    if (choices[i].currentLevel < best.currentLevel) {
      best = choices[i];
    }
  }
  return best;
}
