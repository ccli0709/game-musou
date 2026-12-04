import { PassiveId, WeaponId } from './weapons.ts';
import { WavePhase } from './waves.ts';

export interface EnemyConfig {
  id: string;
  typeIndex: number;
  name: string;
  baseHp: number;
  baseSpeed: number;
  radius: number;
  knockbackResist: number;
  xpValue: number;
  flags: number;
}

export interface WeaponJsonConfig {
  id: WeaponId;
  name: string;
  shortName: string;
  evoName: string;
  evoTriggerPassive: PassiveId;
  unlockDesc: string;
  levelDescs: string[];
  evoDesc: string;
}

export interface PassiveJsonConfig {
  id: PassiveId;
  name: string;
  shortName: string;
  desc: string;
}

export type MapObstacleKind =
  | 'pillar'
  | 'pit'
  | 'barrel'
  | 'poison_swamp'
  | 'spikes'
  | 'ice'
  | 'lava'
  | 'heal_zone'
  | 'wind_boost';

export interface MapObstacle {
  x: number;
  y: number;
  radius: number;
  kind?: MapObstacleKind;
  blocksMovement?: boolean;
  blocksProjectiles?: boolean;
}

export function isObstacleBlockingMove(obs: MapObstacle): boolean {
  if (obs.kind === 'pit') return false;
  if (obs.blocksMovement !== undefined) return obs.blocksMovement;
  const k = obs.kind ?? 'pillar';
  return k === 'pillar' || k === 'barrel';
}

export function isObstacleBlockingProj(obs: MapObstacle): boolean {
  if (obs.blocksProjectiles !== undefined) return obs.blocksProjectiles;
  const k = obs.kind ?? 'pillar';
  return k === 'pillar' || k === 'barrel';
}

export type FloorStyleId = 'grass' | 'sand' | 'badlands' | 'old_tile';

export interface MapConfig {
  id: string;
  name: string;
  groundTint: string;
  ambientColor: string;
  floorStyle?: FloorStyleId;
  floorVariant?: number; // -1 or undefined = random mix of 6 variants; 0..5 = specific variant
  floorSeed?: number;
  arenaBounds: { halfW: number; halfH: number } | null;
  obstacles: MapObstacle[];
}

export interface GameEventConfig {
  id: string;
  name: string;
  triggerType: 'ON_TIME' | 'ON_KILLS';
  triggerValue: number;
  actionType: 'SPAWN_ELITE' | 'RING_SIEGE' | 'DROP_MAGNET';
  payload: Record<string, number>;
}

export interface StoryLine {
  speaker: string;
  text: string;
}

export interface StoryConfig {
  id: string;
  title: string;
  lines: StoryLine[];
}

export interface StageConfig {
  id: string;
  order: number;
  name: string;
  desc: string;
  mapId: string;
  bossId: string;
  bossSpawnSec: number;
  hpScale: number;
  speedScale: number;
  baseSoulReward: number;
  eventIds: string[];
  storyHooks?: {
    onStart?: string;
    onBossSpawn?: string;
    onVictory?: string;
  };
  waveCurve: WavePhase[];
}

export interface CharacterConfig {
  id: string;
  name: string;
  title: string;
  desc: string;
  unlockCost: number;
  startWeapon: WeaponId;
  tint: string;
  moveSpeedBonus: number; // e.g. 0.15 = +15%
  areaBonus: number;      // e.g. 0.25 = +25%
  cooldownBonus: number;  // e.g. 0.15 = -15% cooldown
  damageBonus: number;    // e.g. 0.12 = +12%
  xpBonus: number;        // e.g. 0.25 = +25% XP
  barrelDamageMult: number;
  dashSlash: boolean;
}

export interface GameContentBundle {
  enemies: EnemyConfig[];
  weapons: WeaponJsonConfig[];
  passives: PassiveJsonConfig[];
  maps: MapConfig[];
  events: GameEventConfig[];
  stories: StoryConfig[];
  stages: StageConfig[];
  characters: CharacterConfig[];
  enemyById: Record<string, EnemyConfig>;
  enemyByTypeIndex: Record<number, EnemyConfig>;
  mapById: Record<string, MapConfig>;
  eventById: Record<string, GameEventConfig>;
  storyById: Record<string, StoryConfig>;
  stageById: Record<string, StageConfig>;
  characterById: Record<string, CharacterConfig>;
}
