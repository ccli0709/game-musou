import {
  EnemyConfig,
  GameContentBundle,
  GameEventConfig,
  MapConfig,
  PassiveJsonConfig,
  StageConfig,
  StoryConfig,
  WeaponJsonConfig,
} from './types.ts';

async function fetchJson<T>(url: string): Promise<T> {
  const res = await fetch(url, { cache: 'no-cache' });
  if (!res.ok) throw new Error(`Failed to load ${url}: ${res.status}`);
  return (await res.json()) as T;
}

export async function loadGameContent(): Promise<GameContentBundle> {
  const [enemies, weapons, passives, maps, events, stories, stages] = await Promise.all([
    fetchJson<EnemyConfig[]>('/data/enemies.json'),
    fetchJson<WeaponJsonConfig[]>('/data/weapons.json'),
    fetchJson<PassiveJsonConfig[]>('/data/passives.json'),
    fetchJson<MapConfig[]>('/data/maps.json'),
    fetchJson<GameEventConfig[]>('/data/events.json'),
    fetchJson<StoryConfig[]>('/data/stories.json'),
    fetchJson<StageConfig[]>('/data/stages.json'),
  ]);

  stages.sort((a, b) => a.order - b.order);

  const enemyById: Record<string, EnemyConfig> = {};
  const enemyByTypeIndex: Record<number, EnemyConfig> = {};
  for (const e of enemies) {
    enemyById[e.id] = e;
    enemyByTypeIndex[e.typeIndex] = e;
  }

  const mapById: Record<string, MapConfig> = {};
  for (const m of maps) mapById[m.id] = m;

  const eventById: Record<string, GameEventConfig> = {};
  for (const ev of events) eventById[ev.id] = ev;

  const storyById: Record<string, StoryConfig> = {};
  for (const st of stories) storyById[st.id] = st;

  const stageById: Record<string, StageConfig> = {};
  for (const s of stages) stageById[s.id] = s;

  return {
    enemies,
    weapons,
    passives,
    maps,
    events,
    stories,
    stages,
    enemyById,
    enemyByTypeIndex,
    mapById,
    eventById,
    storyById,
    stageById,
  };
}
