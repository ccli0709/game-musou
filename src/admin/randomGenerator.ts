import {
  CharacterConfig,
  EnemyConfig,
  GameEventConfig,
  MapConfig,
  MapObstacle,
  MapObstacleKind,
  PassiveJsonConfig,
  StageConfig,
  StoryConfig,
  WeaponJsonConfig,
} from '../data/types.ts';
import { CmsBundle } from './cmsClient.ts';

function pick<T>(arr: readonly T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

function randInt(min: number, max: number): number {
  return Math.floor(min + Math.random() * (max - min + 1));
}

function randFloat(min: number, max: number, digits = 2): number {
  const v = min + Math.random() * (max - min);
  return Number(v.toFixed(digits));
}

const MOB_PREFIXES = ['赤紅', '暗影', '狂暴', '腐化', '鋼鐵', '深淵', '幽冥', '熔岩', '霜寒'];
const MOB_NOUNS_NORMAL = ['史萊姆', '妖精', '骷髏兵', '魔犬', '遊魂'];
const MOB_NOUNS_FAST = ['疾風小鬼', '影蝠', '迅猛蛛', '獵手'];
const MOB_NOUNS_TANK = ['重裝盾衛', '石像鬼', '鐵甲魔像', '巨魔'];
const BOSS_TITLES = ['深淵領主', '煉獄魔君', '噬魂古龍', '終焉戰神', '虛空主宰'];

export function generateRandomEnemies(count: number): EnemyConfig[] {
  const n = Math.max(1, Math.min(20, count));
  const result: EnemyConfig[] = [];
  const ts = Date.now().toString(36).slice(-3);

  for (let i = 0; i < n; i++) {
    // Ensure at least one Boss if count >= 2 (last slot)
    const isBoss = n >= 2 && i === n - 1;
    if (isBoss) {
      const title = pick(BOSS_TITLES);
      result.push({
        id: `boss_${ts}_${i}`,
        typeIndex: 3,
        name: title,
        baseHp: randInt(7500, 12500),
        baseSpeed: randInt(105, 125),
        radius: 30,
        knockbackResist: 0.96,
        xpValue: 500,
        flags: 2,
      });
      continue;
    }

    // Balance roles across normal(0), fast(1), tank(2)
    const role = i % 3;
    if (role === 0) {
      result.push({
        id: `mob_${ts}_${i}`,
        typeIndex: 0,
        name: `${pick(MOB_PREFIXES)}${pick(MOB_NOUNS_NORMAL)}`,
        baseHp: randInt(22, 34),
        baseSpeed: randInt(95, 112),
        radius: 12,
        knockbackResist: 0,
        xpValue: randInt(9, 13),
        flags: 0,
      });
    } else if (role === 1) {
      result.push({
        id: `fast_${ts}_${i}`,
        typeIndex: 1,
        name: `${pick(MOB_PREFIXES)}${pick(MOB_NOUNS_FAST)}`,
        baseHp: randInt(14, 22),
        baseSpeed: randInt(135, 165),
        radius: 10,
        knockbackResist: 0,
        xpValue: randInt(12, 16),
        flags: 0,
      });
    } else {
      result.push({
        id: `tank_${ts}_${i}`,
        typeIndex: 2,
        name: `${pick(MOB_PREFIXES)}${pick(MOB_NOUNS_TANK)}`,
        baseHp: randInt(70, 105),
        baseSpeed: randInt(70, 86),
        radius: 15,
        knockbackResist: randFloat(0.45, 0.65),
        xpValue: randInt(24, 34),
        flags: 0,
      });
    }
  }

  return result;
}

const WEAPON_TEMPLATES: {
  id: WeaponJsonConfig['id'];
  names: [string, string][];
  evoNames: string[];
  unlockDesc: string;
  evoDesc: string;
}[] = [
  {
    id: 'knife',
    names: [['扇形飛刀', '飛刀'], ['追影苦無', '苦無'], ['寒霜飛刃', '飛刃']],
    evoNames: ['幻影千刃', '無盡飛蝗', '星辰連閃'],
    unlockDesc: '自動鎖定最近敵人發射扇形彈幕',
    evoDesc: '超武進化：極速連射 9 刃高穿透彈幕',
  },
  {
    id: 'bomb',
    names: [['震盪爆彈', '爆彈'], ['熾焰手雷', '手雷'], ['轟天迫擊', '迫擊']],
    evoNames: ['末日隕星', '滅世核爆', '天火降臨'],
    unlockDesc: '拋物線投擲爆彈，落地範圍傷害與 2.5D 擊飛',
    evoDesc: '超武進化：連續轟炸 3 顆超大範圍隕星並強效擊飛',
  },
  {
    id: 'orbit',
    names: [['護體飛輪', '飛輪'], ['旋風護刃', '護刃'], ['聖盾光輪', '光輪']],
    evoNames: ['血月輪舞', '蒼穹劍陣', '永恆鋸齒'],
    unlockDesc: '召喚繞身旋轉武器，持續切割並擊退近身敵人',
    evoDesc: '超武進化：6 枚巨輪常駐高速旋斬，近身禁區',
  },
  {
    id: 'whip',
    names: [['裂空重鞭', '重鞭'], ['破軍橫掃', '橫掃'], ['狂雷鞭影', '鞭影']],
    evoNames: ['審判魔鞭', '修羅斷空', '血色殘響'],
    unlockDesc: '朝面朝方向打出橫向大範圍斬擊與強擊退',
    evoDesc: '超武進化：雙向超寬重擊，命中附帶生命汲取',
  },
  {
    id: 'lightning',
    names: [['召雷術', '召雷'], ['天罰落雷', '落雷'], ['電磁風暴', '電暴']],
    evoNames: ['九天雷獄', '雷神天怒', '蒼雷審判'],
    unlockDesc: '隨機鎖定視野內敵群劈落天雷，造成小範圍爆發',
    evoDesc: '超武進化：9 道天雷狂轟，大範圍感電擊飛',
  },
  {
    id: 'boomerang',
    names: [['迴旋戰斧', '戰斧'], ['回力死鐮', '死鐮'], ['風暴迴旋刃', '迴旋刃']],
    evoNames: ['風暴死鐮', '冥界圓月', '無盡旋刈'],
    unlockDesc: '朝敵群擲出迴旋武器，飛回時再次貫穿目標',
    evoDesc: '超武進化：4 把高速大型貫穿死鐮來回絞殺',
  },
];

export function generateRandomWeapons(
  count: number,
  bundle: CmsBundle,
): WeaponJsonConfig[] {
  const n = Math.max(1, Math.min(WEAPON_TEMPLATES.length, count));
  const passiveIds = bundle.passives.map((p) => p.id);

  return WEAPON_TEMPLATES.slice(0, n).map((tpl, idx) => {
    const [name, shortName] = pick(tpl.names);
    const triggerPassive =
      passiveIds.length > 0
        ? passiveIds[idx % passiveIds.length]
        : 'might';
    return {
      id: tpl.id,
      name,
      shortName,
      evoName: pick(tpl.evoNames),
      evoTriggerPassive: triggerPassive,
      unlockDesc: tpl.unlockDesc,
      levelDescs: [
        `解鎖${name}基礎型態`,
        `${shortName}傷害與投射數提升`,
        `${shortName}攻擊範圍/穿透強化`,
        `${shortName}冷卻縮短，輸出效率上升`,
        `${shortName}達到滿階，準備進化超武`,
      ],
      evoDesc: tpl.evoDesc,
    };
  });
}

const PASSIVE_TEMPLATES: PassiveJsonConfig[] = [
  { id: 'might', name: '狂戰之力', shortName: '狂戰', desc: '全武器傷害 +18%' },
  { id: 'haste', name: '疾風冷卻', shortName: '疾風', desc: '全武器攻擊冷卻 -10%' },
  { id: 'area', name: '廣域擴散', shortName: '廣域', desc: '全武器攻擊與爆破範圍 +15%' },
  { id: 'magnet', name: '聚魂磁石', shortName: '磁石', desc: '經驗與道具吸取半徑 +35%' },
  { id: 'swift', name: '神行靴', shortName: '神行', desc: '角色移動速度 +12%' },
  { id: 'vitality', name: '生機護符', shortName: '生機', desc: '最大生命 +25 並立即回復 30 HP' },
];

const PASSIVE_FLAVOR: Record<PassiveJsonConfig['id'], [string, string][]> = {
  might: [['狂戰之力', '狂戰'], ['修羅戰意', '修羅'], ['破軍紋章', '破軍']],
  haste: [['疾風冷卻', '疾風'], ['迅捷秘典', '迅捷'], ['時間沙漏', '沙漏']],
  area: [['廣域擴散', '廣域'], ['膨脹法球', '膨脹'], ['震波增幅', '增幅']],
  magnet: [['聚魂磁石', '磁石'], ['引力核心', '引力'], ['吸星護石', '吸星']],
  swift: [['神行靴', '神行'], ['御風羽翼', '羽翼'], ['影步長靴', '影步']],
  vitality: [['生機護符', '生機'], ['不朽之心', '不朽'], ['翠綠聖盃', '聖盃']],
};

export function generateRandomPassives(count: number): PassiveJsonConfig[] {
  const n = Math.max(1, Math.min(PASSIVE_TEMPLATES.length, count));
  return PASSIVE_TEMPLATES.slice(0, n).map((base) => {
    const [name, shortName] = pick(PASSIVE_FLAVOR[base.id]);
    return { ...base, name, shortName };
  });
}

export function generateRandomEvents(count: number): GameEventConfig[] {
  const n = Math.max(1, Math.min(12, count));
  const result: GameEventConfig[] = [];
  const ts = Date.now().toString(36).slice(-3);

  for (let i = 0; i < n; i++) {
    // Monotonically increasing timeline from ~45s to ~240s
    const ratio = (i + 1) / (n + 1);
    const triggerSec = Math.round(35 + ratio * 210);
    const hpScale = Number((1.2 + ratio * 2.0).toFixed(2));
    const roll = i % 3;

    if (roll === 0) {
      result.push({
        id: `evt_${ts}_${i}`,
        name: `先遣精英突襲 #${i + 1}`,
        triggerType: 'ON_TIME',
        triggerValue: triggerSec,
        actionType: 'SPAWN_ELITE',
        payload: { count: 1 + Math.floor(ratio * 2), hpScale },
      });
    } else if (roll === 1) {
      result.push({
        id: `evt_${ts}_${i}`,
        name: `魔物圍城潮 #${i + 1}`,
        triggerType: 'ON_TIME',
        triggerValue: triggerSec,
        actionType: 'RING_SIEGE',
        payload: {
          ringCount: Math.round(28 + ratio * 26),
          eliteCount: 1 + Math.floor(ratio * 2),
          hpScale,
        },
      });
    } else {
      result.push({
        id: `evt_${ts}_${i}`,
        name: `戰場磁鐵空投 #${i + 1}`,
        triggerType: 'ON_TIME',
        triggerValue: triggerSec,
        actionType: 'DROP_MAGNET',
        payload: {},
      });
    }
  }
  return result;
}

const STORY_ARCHETYPES = [
  {
    title: '戰線緊急警報',
    lines: [
      { speaker: '斥候', text: '前方偵測到大量魔物正在集結，防線即將承壓！' },
      { speaker: '指揮官', text: '全武器系統上線，優先清出走位空間！' },
    ],
  },
  {
    title: '深淵首領現身',
    lines: [
      { speaker: '深淵領主', text: '能撐到這裡算你們有些本事，但一切到此為止了！' },
      { speaker: '指揮官', text: '注意避開跳躍砸地範圍，集中火力擊殺！' },
    ],
  },
  {
    title: '戰役勝利回報',
    lines: [
      { speaker: '斥候', text: '敵軍首領已經倒下，剩餘魔物正在潰散！' },
      { speaker: '指揮官', text: '做得好，收集戰利品並準備推進下一戰區。' },
    ],
  },
];

export function generateRandomStories(count: number): StoryConfig[] {
  const n = Math.max(1, Math.min(12, count));
  const ts = Date.now().toString(36).slice(-3);
  const result: StoryConfig[] = [];

  for (let i = 0; i < n; i++) {
    const tpl = STORY_ARCHETYPES[i % STORY_ARCHETYPES.length];
    result.push({
      id: `story_${ts}_${i}`,
      title: `${tpl.title} (${i + 1})`,
      lines: tpl.lines.map((l) => ({ ...l })),
    });
  }
  return result;
}

const MAP_THEMES: {
  name: string;
  groundTint: string;
  ambientColor: string;
  floorStyle: MapConfig['floorStyle'];
}[] = [
  { name: '荒野前哨', groundTint: '#ffffff', ambientColor: '#111418', floorStyle: 'grass' },
  { name: '焦土峽谷', groundTint: '#ffffff', ambientColor: '#1c130e', floorStyle: 'badlands' },
  { name: '深淵王座', groundTint: '#ffffff', ambientColor: '#150e1c', floorStyle: 'old_tile' },
  { name: '流沙遺跡', groundTint: '#ffffff', ambientColor: '#261e12', floorStyle: 'sand' },
  { name: '腐化沼澤', groundTint: '#86efac', ambientColor: '#0d1b12', floorStyle: 'grass' },
];

export function generateRandomMaps(count: number): MapConfig[] {
  const n = Math.max(1, Math.min(10, count));
  const ts = Date.now().toString(36).slice(-3);
  const result: MapConfig[] = [];

  for (let i = 0; i < n; i++) {
    const theme = MAP_THEMES[i % MAP_THEMES.length];
    // Arena tightens gradually as map index increases
    const shrink = Math.min(0.35, i * 0.08);
    const halfW = Math.round(1500 * (1 - shrink));
    const halfH = Math.round(1100 * (1 - shrink));

    const obsCount = randInt(5, 9);
    const allKinds: MapObstacleKind[] = [
      'pillar',
      'pit',
      'barrel',
      'poison_swamp',
      'spikes',
      'ice',
      'lava',
      'heal_zone',
      'wind_boost',
    ];
    const obstacles: MapObstacle[] = [];
    for (let o = 0; o < obsCount; o++) {
      for (let attempt = 0; attempt < 20; attempt++) {
        const x = randInt(-halfW + 180, halfW - 180);
        const y = randInt(-halfH + 180, halfH - 180);
        if (Math.hypot(x, y) < 160) continue;
        const overlaps = obstacles.some(
          (ex) => Math.hypot(ex.x - x, ex.y - y) < ex.radius + 95,
        );
        if (overlaps) continue;

        const kind = allKinds[o % allKinds.length];
        obstacles.push({
          x,
          y,
          radius: kind === 'barrel' ? 24 : kind === 'pillar' ? randInt(32, 44) : randInt(40, 56),
          kind,
          blocksMovement: kind === 'pillar' || kind === 'pit' || kind === 'barrel',
          blocksProjectiles: kind === 'pillar' || kind === 'barrel',
        });
        break;
      }
    }

    result.push({
      id: `map_${ts}_${i}`,
      name: `${theme.name} #${i + 1}`,
      groundTint: theme.groundTint,
      ambientColor: theme.ambientColor,
      floorStyle: theme.floorStyle,
      floorVariant: -1,
      floorSeed: randInt(1000, 99999),
      arenaBounds: { halfW, halfH },
      obstacles,
    });
  }
  return result;
}

export function generateRandomStages(
  count: number,
  bundle: CmsBundle,
): StageConfig[] {
  const n = Math.max(1, Math.min(10, count));
  const ts = Date.now().toString(36).slice(-3);

  const maps = bundle.maps;
  const bosses = bundle.enemies.filter((e) => (e.flags & 2) !== 0);
  const bossPool = bosses.length > 0 ? bosses : bundle.enemies;
  const events = bundle.events;
  const stories = bundle.stories;

  const result: StageConfig[] = [];
  for (let i = 0; i < n; i++) {
    const order = i + 1;
    const hpScale = Number((1 + i * 0.45).toFixed(2));
    const speedScale = Number((1 + i * 0.08).toFixed(2));
    const baseSoulReward = 100 + i * 90;

    const mapId = maps[i % maps.length]?.id ?? '';
    const bossId = bossPool[i % bossPool.length]?.id ?? '';

    const densityBoost = 1 + i * 0.25;
    const waveCurve = [
      {
        startSec: 0,
        endSec: 60,
        targetCount: Math.round(120 * densityBoost),
        spawnInterval: Math.max(0.45, Number((0.9 - i * 0.08).toFixed(2))),
        batchSize: Math.round(12 * densityBoost),
        hpMult: 1.0,
        speedMult: 1.0,
        weights: [0.8, 0.2, 0.0] as [number, number, number],
      },
      {
        startSec: 60,
        endSec: 150,
        targetCount: Math.round(550 * densityBoost),
        spawnInterval: Math.max(0.35, Number((0.65 - i * 0.06).toFixed(2))),
        batchSize: Math.round(28 * densityBoost),
        hpMult: 1.45,
        speedMult: 1.08,
        weights: [0.55, 0.3, 0.15] as [number, number, number],
      },
      {
        startSec: 150,
        endSec: 180,
        targetCount: Math.round(1100 * densityBoost),
        spawnInterval: 0.42,
        batchSize: Math.round(45 * densityBoost),
        hpMult: 1.9,
        speedMult: 1.12,
        weights: [0.5, 0.3, 0.2] as [number, number, number],
      },
      {
        startSec: 180,
        endSec: 270,
        targetCount: Math.min(3000, Math.round(2000 * densityBoost)),
        spawnInterval: 0.32,
        batchSize: Math.round(68 * densityBoost),
        hpMult: 2.5,
        speedMult: 1.18,
        weights: [0.45, 0.3, 0.25] as [number, number, number],
      },
      {
        startSec: 270,
        endSec: 300,
        targetCount: Math.min(2000, Math.round(1200 * densityBoost)),
        spawnInterval: 0.5,
        batchSize: Math.round(35 * densityBoost),
        hpMult: 3.0,
        speedMult: 1.2,
        weights: [0.45, 0.3, 0.25] as [number, number, number],
      },
    ];

    result.push({
      id: `stage_${ts}_${order}`,
      order,
      name: `第 ${order} 章：${maps[i % maps.length]?.name ?? '未知戰區'}`,
      desc: `難度係數 ${hpScale}x，推薦累積魂晶強化天賦後挑戰。`,
      mapId,
      bossId,
      bossSpawnSec: 270,
      hpScale,
      speedScale,
      baseSoulReward,
      eventIds: events.slice(0, 3).map((e) => e.id),
      storyHooks: {
        onStart: stories[0]?.id,
        onBossSpawn: stories[1]?.id ?? stories[0]?.id,
        onVictory: stories[2]?.id,
      },
      waveCurve,
    });
  }

  return result;
}

const CHAR_ARCHETYPES = [
  { name: '劍豪', title: '疾風劍聖', weapon: 'whip' as const, tint: '#ffffff', spd: 0.15, area: 0, cd: 0, dmg: 0, xp: 0, barrel: 1, dashSlash: true },
  { name: '爆破手', title: '狂熱火藥師', weapon: 'bomb' as const, tint: '#fb923c', spd: 0, area: 0.25, cd: 0, dmg: 0, xp: 0, barrel: 2.5, dashSlash: false },
  { name: '雷法師', title: '九天雷使', weapon: 'lightning' as const, tint: '#c084fc', spd: 0, area: 0, cd: 0.15, dmg: 0, xp: 0.25, barrel: 1, dashSlash: false },
  { name: '影刃遊俠', title: '千刃獵手', weapon: 'knife' as const, tint: '#34d399', spd: 0.08, area: 0, cd: 0, dmg: 0.12, xp: 0, barrel: 1, dashSlash: false },
  { name: '血月武僧', title: '輪舞宗師', weapon: 'orbit' as const, tint: '#f43f5e', spd: 0.05, area: 0.15, cd: 0.05, dmg: 0.08, xp: 0, barrel: 1, dashSlash: false },
  { name: '死神獵人', title: '風暴收割者', weapon: 'boomerang' as const, tint: '#2dd4bf', spd: 0.1, area: 0.1, cd: 0.1, dmg: 0.05, xp: 0.1, barrel: 1, dashSlash: false },
];

export function generateRandomCharacters(
  count: number,
  bundle: CmsBundle,
): CharacterConfig[] {
  const n = Math.max(1, Math.min(10, count));
  const ts = Date.now().toString(36).slice(-3);
  const validWeapons = new Set(bundle.weapons.map((w) => w.id));
  const fallbackW = bundle.weapons[0]?.id ?? 'knife';

  const result: CharacterConfig[] = [];
  for (let i = 0; i < n; i++) {
    const base = CHAR_ARCHETYPES[i % CHAR_ARCHETYPES.length];
    const startWeapon = validWeapons.has(base.weapon) ? base.weapon : fallbackW;
    const unlockCost = i === 0 ? 0 : 80 + i * 50;
    result.push({
      id: i === 0 ? 'kensei' : `char_${ts}_${i}`,
      name: i < CHAR_ARCHETYPES.length ? base.name : `${base.name} #${i + 1}`,
      title: base.title,
      desc: `初始武器「${startWeapon}」，解鎖消耗 ${unlockCost} 魂晶。`,
      unlockCost,
      startWeapon,
      tint: base.tint,
      moveSpeedBonus: base.spd,
      areaBonus: base.area,
      cooldownBonus: base.cd,
      damageBonus: base.dmg,
      xpBonus: base.xp,
      barrelDamageMult: base.barrel,
      dashSlash: base.dashSlash,
    });
  }
  return result;
}
