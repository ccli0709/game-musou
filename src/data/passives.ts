import { PassiveId } from './weapons.ts';

export interface PassiveDef {
  id: PassiveId;
  name: string;
  shortName: string;
  desc: string;
}

export const PASSIVE_DEFS: Record<PassiveId, PassiveDef> = {
  might: {
    id: 'might',
    name: '狂戰之力',
    shortName: '狂戰',
    desc: '全武器傷害 +18%',
  },
  haste: {
    id: 'haste',
    name: '疾風冷卻',
    shortName: '疾風',
    desc: '全武器攻擊冷卻 -10%',
  },
  area: {
    id: 'area',
    name: '廣域擴散',
    shortName: '廣域',
    desc: '全武器攻擊與爆破範圍 +15%',
  },
  magnet: {
    id: 'magnet',
    name: '聚魂磁石',
    shortName: '磁石',
    desc: '經驗與道具吸取半徑 +35%',
  },
  swift: {
    id: 'swift',
    name: '神行靴',
    shortName: '神行',
    desc: '角色移動速度 +12%',
  },
  vitality: {
    id: 'vitality',
    name: '生機護符',
    shortName: '生機',
    desc: '最大生命 +25 並立即回復 30 HP',
  },
};

export const PASSIVE_IDS = Object.keys(PASSIVE_DEFS) as PassiveId[];
