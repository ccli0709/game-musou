export type DifficultyTier = 'NORMAL' | 'HARD' | 'HELL';

export interface DifficultyConfig {
  tier: DifficultyTier;
  label: string;
  hpMult: number;
  speedMult: number;
  rewardMult: number;
  color: string;
}

export const DIFFICULTY_MAP: Record<DifficultyTier, DifficultyConfig> = {
  NORMAL: { tier: 'NORMAL', label: '普通', hpMult: 1.0, speedMult: 1.0, rewardMult: 1.0, color: '#4ade80' },
  HARD: { tier: 'HARD', label: '困難', hpMult: 1.6, speedMult: 1.12, rewardMult: 1.6, color: '#fbbf24' },
  HELL: { tier: 'HELL', label: '煉獄', hpMult: 2.5, speedMult: 1.25, rewardMult: 2.5, color: '#f87171' },
};

export type MetaTalentId = 'might' | 'vitality' | 'swift' | 'greed' | 'magnet';

export interface MetaTalentDef {
  id: MetaTalentId;
  name: string;
  desc: string;
  maxLevel: number;
  baseCost: number;
  costStep: number;
}

export const META_TALENTS: MetaTalentDef[] = [
  { id: 'might', name: '戰魂強化', desc: '初始全武器傷害 +8% / 級', maxLevel: 5, baseCost: 60, costStep: 50 },
  { id: 'vitality', name: '不屈體魄', desc: '初始最大生命 +20 / 級', maxLevel: 5, baseCost: 50, costStep: 45 },
  { id: 'swift', name: '疾風步履', desc: '初始移動速度 +5% / 級', maxLevel: 5, baseCost: 50, costStep: 45 },
  { id: 'greed', name: '魂晶掠奪', desc: '結算魂晶獲取 +15% / 級', maxLevel: 5, baseCost: 70, costStep: 60 },
  { id: 'magnet', name: '靈脈磁場', desc: '初始拾取半徑 +15% / 級', maxLevel: 5, baseCost: 45, costStep: 40 },
];

export interface EndlessRecord {
  kills: number;
  timeSec: number;
  stageName: string;
  charName: string;
}

export interface MetaSaveData {
  souls: number;
  unlockedOrder: number;
  clearedDiffs: Record<string, DifficultyTier[]>;
  talents: Record<MetaTalentId, number>;
  unlockedCharacters: string[];
  selectedCharacterId: string;
  endlessRecords: EndlessRecord[];
}

const SAVE_KEY = 'musou_save_v1';

export function loadMetaSave(): MetaSaveData {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<MetaSaveData>;
      return {
        souls: parsed.souls ?? 0,
        unlockedOrder: parsed.unlockedOrder ?? 1,
        clearedDiffs: parsed.clearedDiffs ?? {},
        talents: {
          might: parsed.talents?.might ?? 0,
          vitality: parsed.talents?.vitality ?? 0,
          swift: parsed.talents?.swift ?? 0,
          greed: parsed.talents?.greed ?? 0,
          magnet: parsed.talents?.magnet ?? 0,
        },
        unlockedCharacters: parsed.unlockedCharacters ?? ['kensei'],
        selectedCharacterId: parsed.selectedCharacterId ?? 'kensei',
        endlessRecords: Array.isArray(parsed.endlessRecords) ? parsed.endlessRecords : [],
      };
    }
  } catch {
    // ignore storage errors
  }

  return {
    souls: 0,
    unlockedOrder: 1,
    clearedDiffs: {},
    talents: { might: 0, vitality: 0, swift: 0, greed: 0, magnet: 0 },
    unlockedCharacters: ['kensei'],
    selectedCharacterId: 'kensei',
    endlessRecords: [],
  };
}

export function recordEndlessScore(
  save: MetaSaveData,
  entry: EndlessRecord,
): void {
  save.endlessRecords.push(entry);
  save.endlessRecords.sort((a, b) => b.kills - a.kills || b.timeSec - a.timeSec);
  if (save.endlessRecords.length > 5) {
    save.endlessRecords.length = 5;
  }
  saveMetaSave(save);
}

export function saveMetaSave(data: MetaSaveData): void {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(data));
  } catch {
    // ignore storage errors
  }
}

export function getTalentCost(def: MetaTalentDef, currentLevel: number): number {
  return def.baseCost + currentLevel * def.costStep;
}

export function isDifficultyUnlocked(
  save: MetaSaveData,
  stageId: string,
  tier: DifficultyTier,
): boolean {
  if (tier === 'NORMAL') return true;
  const cleared = save.clearedDiffs[stageId] ?? [];
  if (tier === 'HARD') return cleared.includes('NORMAL');
  return cleared.includes('HARD');
}
