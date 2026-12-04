import {
  CharacterConfig,
  EnemyConfig,
  GameEventConfig,
  MapConfig,
  PassiveJsonConfig,
  StageConfig,
  StoryConfig,
  WeaponJsonConfig,
} from '../data/types.ts';

export interface CmsBundle {
  enemies: EnemyConfig[];
  weapons: WeaponJsonConfig[];
  passives: PassiveJsonConfig[];
  maps: MapConfig[];
  events: GameEventConfig[];
  stories: StoryConfig[];
  stages: StageConfig[];
  characters: CharacterConfig[];
}

export type CmsCollectionKey = keyof CmsBundle;

export async function fetchCmsAll(): Promise<CmsBundle> {
  const res = await fetch('/api/cms/all', { cache: 'no-cache' });
  if (!res.ok) {
    throw new Error(`CMS API 讀取失敗 (${res.status})，請確認使用 npm run dev 啟動`);
  }
  return (await res.json()) as CmsBundle;
}

export async function saveCmsCollection<K extends CmsCollectionKey>(
  key: K,
  items: CmsBundle[K],
): Promise<{ ok: boolean; count: number }> {
  const res = await fetch(`/api/cms/${key}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(items),
  });
  const body = (await res.json()) as { ok?: boolean; count?: number; error?: string };
  if (!res.ok) {
    throw new Error(body.error ?? `儲存失敗 (${res.status})`);
  }
  return { ok: true, count: body.count ?? items.length };
}
