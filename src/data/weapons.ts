export type WeaponId =
  | 'knife'
  | 'bomb'
  | 'orbit'
  | 'whip'
  | 'lightning'
  | 'boomerang';

export type PassiveId =
  | 'might'
  | 'haste'
  | 'area'
  | 'magnet'
  | 'swift'
  | 'vitality';

export interface WeaponDef {
  id: WeaponId;
  name: string;
  shortName: string;
  evoName: string;
  evoTriggerPassive: PassiveId;
  unlockDesc: string;
  levelDescs: string[];
  evoDesc: string;
}

export const WEAPON_DEFS: Record<WeaponId, WeaponDef> = {
  knife: {
    id: 'knife',
    name: '扇形飛刀',
    shortName: '飛刀',
    evoName: '幻影千刃',
    evoTriggerPassive: 'haste',
    unlockDesc: '自動鎖定最近敵人發射扇形飛刀',
    levelDescs: [
      '發射 3 把飛刀',
      '飛刀數量 +2，傷害提升',
      '冷卻縮短，穿透 +1',
      '飛刀數量 +2，傷害提升',
      '冷卻大幅縮短，穿透 +1',
    ],
    evoDesc: '超武進化：極速連射 9 刃貫穿彈幕，徹底撕裂怪海',
  },
  bomb: {
    id: 'bomb',
    name: '震盪爆彈',
    shortName: '爆彈',
    evoName: '末日隕星',
    evoTriggerPassive: 'area',
    unlockDesc: '拋物線投擲爆彈，落地範圍傷害與 2.5D 擊飛',
    levelDescs: [
      '投擲 1 顆震盪爆彈',
      '爆破半徑 +15%，傷害 +28%',
      '同時投擲 2 顆爆彈',
      '爆破半徑 +15%，冷卻縮短',
      '傷害大幅提升，擊飛強化',
    ],
    evoDesc: '超武進化：連續轟炸 3 顆超大範圍隕星，強效擊飛清場',
  },
  orbit: {
    id: 'orbit',
    name: '護體飛輪',
    shortName: '飛輪',
    evoName: '血月輪舞',
    evoTriggerPassive: 'might',
    unlockDesc: '召喚繞身旋轉飛輪，持續切割並擊退近身敵人',
    levelDescs: [
      '召喚 2 枚旋轉飛輪',
      '飛輪數量 +1，轉速提升',
      '軌道半徑擴大，傷害提升',
      '飛輪數量 +1，持續時間延長',
      '飛輪數量 +1，傷害大幅提升',
    ],
    evoDesc: '超武進化：6 枚血月巨輪常駐高速旋斬，近身禁區',
  },
  whip: {
    id: 'whip',
    name: '裂空重鞭',
    shortName: '重鞭',
    evoName: '審判魔鞭',
    evoTriggerPassive: 'vitality',
    unlockDesc: '朝面朝方向打出橫向大範圍裂空斬擊與強擊退',
    levelDescs: [
      '前方打出橫向裂空斬',
      '斬擊範圍 +20%，傷害提升',
      '解鎖前後雙向同時斬擊',
      '冷卻縮短，擊退強化',
      '雙向超寬重擊，傷害大增',
    ],
    evoDesc: '超武進化：雙向審判魔鞭，每次揮擊附帶生命汲取回復',
  },
  lightning: {
    id: 'lightning',
    name: '召雷術',
    shortName: '召雷',
    evoName: '九天雷獄',
    evoTriggerPassive: 'magnet',
    unlockDesc: '隨機鎖定視野內敵群劈落天雷，造成小範圍爆發',
    levelDescs: [
      '每次劈落 2 道天雷',
      '天雷數量 +1，傷害提升',
      '雷擊範圍 +20%，冷卻縮短',
      '天雷數量 +2，傷害提升',
      '高頻率 6 道天雷轟頂',
    ],
    evoDesc: '超武進化：9 道九天雷獄狂轟，附帶大範圍感電衝擊',
  },
  boomerang: {
    id: 'boomerang',
    name: '迴旋戰斧',
    shortName: '戰斧',
    evoName: '風暴死鐮',
    evoTriggerPassive: 'swift',
    unlockDesc: '朝敵群擲出迴旋戰斧，飛回時再次貫穿沿途目標',
    levelDescs: [
      '擲出 1 把迴旋戰斧',
      '戰斧傷害 +30%，速度提升',
      '戰斧數量 +1',
      '斧刃變大，冷卻縮短',
      '擲出 3 把大型戰斧',
    ],
    evoDesc: '超武進化：4 把高速貫穿死鐮，來回絞殺路徑上所有敵人',
  },
};

export const WEAPON_IDS = Object.keys(WEAPON_DEFS) as WeaponId[];
