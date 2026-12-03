import { PlayerBuild } from '../core/GameState.ts';
import { PRNG } from '../core/PRNG.ts';
import { PlayerState } from './MovementSystem.ts';

export interface UpgradeChoice {
  id: string;
  category: 'WEAPON' | 'PASSIVE' | 'BONUS';
  title: string;
  levelLabel: string;
  description: string;
  apply: (build: PlayerBuild, player: PlayerState) => void;
}

export function calcNextLevelXp(level: number): number {
  return Math.round(50 + (level - 1) * 35 + Math.pow(level - 1, 1.35) * 12);
}

/**
 * Generates up to 3 available upgrade choices from the player's current build.
 */
export function rollUpgradeChoices(build: PlayerBuild, prng: PRNG): UpgradeChoice[] {
  const pool: UpgradeChoice[] = [];

  if (build.weapons.knife < 5) {
    const nextLv = build.weapons.knife + 1;
    pool.push({
      id: 'w_knife',
      category: 'WEAPON',
      title: '扇形飛刀',
      levelLabel: `Lv.${nextLv}`,
      description: nextLv % 2 === 0 ? '投射物數量 +2，傷害 +20%' : '射速提升 18%，穿透 +1',
      apply: (b) => {
        b.weapons.knife = nextLv;
      },
    });
  }

  if (build.weapons.bomb < 5) {
    const nextLv = build.weapons.bomb + 1;
    pool.push({
      id: 'w_bomb',
      category: 'WEAPON',
      title: '震盪爆彈',
      levelLabel: nextLv === 1 ? 'NEW!' : `Lv.${nextLv}`,
      description:
        nextLv === 1
          ? '解鎖拋物線炸彈：落地範圍傷害與 2.5D 擊飛'
          : '爆破半徑 +18%，傷害 +25%，冷卻縮短',
      apply: (b) => {
        b.weapons.bomb = nextLv;
      },
    });
  }

  if (build.passives.might < 5) {
    const nextLv = build.passives.might + 1;
    pool.push({
      id: 'p_might',
      category: 'PASSIVE',
      title: '狂戰之力',
      levelLabel: `Lv.${nextLv}`,
      description: '全武器傷害 +18%',
      apply: (b) => {
        b.passives.might = nextLv;
        b.damageMult = 1 + nextLv * 0.18;
      },
    });
  }

  if (build.passives.haste < 5) {
    const nextLv = build.passives.haste + 1;
    pool.push({
      id: 'p_haste',
      category: 'PASSIVE',
      title: '疾風冷卻',
      levelLabel: `Lv.${nextLv}`,
      description: '全武器攻擊冷卻縮短 10%',
      apply: (b) => {
        b.passives.haste = nextLv;
        b.cooldownMult = Math.max(0.45, 1 - nextLv * 0.1);
      },
    });
  }

  if (build.passives.magnet < 5) {
    const nextLv = build.passives.magnet + 1;
    pool.push({
      id: 'p_magnet',
      category: 'PASSIVE',
      title: '聚魂磁石',
      levelLabel: `Lv.${nextLv}`,
      description: '經驗吸取半徑 +35%',
      apply: (b) => {
        b.passives.magnet = nextLv;
        b.pickupRadius = Math.round(100 * (1 + nextLv * 0.35));
      },
    });
  }

  if (build.passives.swift < 5) {
    const nextLv = build.passives.swift + 1;
    pool.push({
      id: 'p_swift',
      category: 'PASSIVE',
      title: '神行靴',
      levelLabel: `Lv.${nextLv}`,
      description: '移動速度 +12%',
      apply: (b, p) => {
        b.passives.swift = nextLv;
        b.moveSpeedMult = 1 + nextLv * 0.12;
        p.speed = 240 * b.moveSpeedMult;
      },
    });
  }

  if (build.passives.vitality < 5) {
    const nextLv = build.passives.vitality + 1;
    pool.push({
      id: 'p_vitality',
      category: 'PASSIVE',
      title: '生機護符',
      levelLabel: `Lv.${nextLv}`,
      description: '最大生命 +25 並立即回復 30 HP',
      apply: (b, p) => {
        b.passives.vitality = nextLv;
        p.maxHp += 25;
        p.hp = Math.min(p.maxHp, p.hp + 30);
      },
    });
  }

  // Fisher-Yates partial shuffle up to 3
  const count = Math.min(3, pool.length);
  for (let i = 0; i < count; i++) {
    const j = i + Math.floor(prng.next() * (pool.length - i));
    const tmp = pool[i];
    pool[i] = pool[j];
    pool[j] = tmp;
  }

  if (count === 0) {
    return [
      {
        id: 'bonus_heal',
        category: 'BONUS',
        title: '戰場補給',
        levelLabel: 'MAX',
        description: '回復 40 HP 並提升 5% 傷害',
        apply: (b, p) => {
          b.damageMult += 0.05;
          p.hp = Math.min(p.maxHp, p.hp + 40);
        },
      },
    ];
  }

  return pool.slice(0, count);
}
