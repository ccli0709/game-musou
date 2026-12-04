import fs from 'node:fs/promises';
import path from 'node:path';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Plugin } from 'vite';

const COLLECTIONS = [
  'enemies',
  'weapons',
  'passives',
  'maps',
  'events',
  'stories',
  'stages',
  'characters',
] as const;

type CollectionName = (typeof COLLECTIONS)[number];

function isCollection(name: string): name is CollectionName {
  return (COLLECTIONS as readonly string[]).includes(name);
}

async function readJson(dataDir: string, name: CollectionName): Promise<unknown[]> {
  const filePath = path.join(dataDir, `${name}.json`);
  const raw = await fs.readFile(filePath, 'utf-8');
  return JSON.parse(raw) as unknown[];
}

async function readBody(req: IncomingMessage): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  return Buffer.concat(chunks).toString('utf-8');
}

function sendJson(res: ServerResponse, status: number, payload: unknown): void {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(payload));
}

async function validateReferences(
  dataDir: string,
  collection: CollectionName,
  items: Record<string, unknown>[],
): Promise<string | null> {
  for (const item of items) {
    if (typeof item.id !== 'string' || !item.id.trim()) {
      return '每筆資料都必須包含非空的字串 id';
    }
  }

  if (collection === 'weapons') {
    const passives = (await readJson(dataDir, 'passives')) as { id: string }[];
    const passiveIds = new Set(passives.map((p) => p.id));
    for (const w of items) {
      const pId = w.evoTriggerPassive;
      if (typeof pId === 'string' && !passiveIds.has(pId)) {
        return `武器 "${w.id}" 引用的超武被動 "${pId}" 不存在於 passives.json`;
      }
    }
  }

  if (collection === 'characters') {
    const weapons = (await readJson(dataDir, 'weapons')) as { id: string }[];
    const weaponIds = new Set(weapons.map((w) => w.id));
    for (const c of items) {
      const wId = c.startWeapon;
      if (typeof wId === 'string' && !weaponIds.has(wId)) {
        return `角色 "${c.id}" 引用的初始武器 "${wId}" 不存在於 weapons.json`;
      }
    }
  }

  if (collection === 'stages') {
    const [maps, enemies, events, stories] = await Promise.all([
      readJson(dataDir, 'maps') as Promise<{ id: string }[]>,
      readJson(dataDir, 'enemies') as Promise<{ id: string }[]>,
      readJson(dataDir, 'events') as Promise<{ id: string }[]>,
      readJson(dataDir, 'stories') as Promise<{ id: string }[]>,
    ]);
    const mapIds = new Set(maps.map((m) => m.id));
    const enemyIds = new Set(enemies.map((e) => e.id));
    const eventIds = new Set(events.map((ev) => ev.id));
    const storyIds = new Set(stories.map((st) => st.id));

    for (const s of items) {
      if (typeof s.mapId === 'string' && !mapIds.has(s.mapId)) {
        return `關卡 "${s.id}" 引用的地圖 "${s.mapId}" 不存在`;
      }
      if (typeof s.bossId === 'string' && !enemyIds.has(s.bossId)) {
        return `關卡 "${s.id}" 引用的 Boss "${s.bossId}" 不存在`;
      }
      if (Array.isArray(s.eventIds)) {
        for (const evId of s.eventIds) {
          if (!eventIds.has(String(evId))) {
            return `關卡 "${s.id}" 引用的事件 "${evId}" 不存在`;
          }
        }
      }
      if (s.storyHooks && typeof s.storyHooks === 'object') {
        const hooks = s.storyHooks as Record<string, unknown>;
        for (const [hookKey, storyId] of Object.entries(hooks)) {
          if (typeof storyId === 'string' && storyId && !storyIds.has(storyId)) {
            return `關卡 "${s.id}" 的劇情鉤子 ${hookKey} ("${storyId}") 不存在`;
          }
        }
      }
    }
  }

  return null;
}

export function cmsPlugin(): Plugin {
  return {
    name: 'musou-local-cms',
    configureServer(server) {
      const dataDir = path.resolve(server.config.root, 'public/data');

      server.middlewares.use(async (req, res, next) => {
        const url = req.url?.split('?')[0] ?? '';
        if (!url.startsWith('/api/cms/')) {
          next();
          return;
        }

        try {
          if (req.method === 'GET' && url === '/api/cms/all') {
            const entries = await Promise.all(
              COLLECTIONS.map(async (name) => [name, await readJson(dataDir, name)] as const),
            );
            sendJson(res, 200, Object.fromEntries(entries));
            return;
          }

          if (req.method === 'PUT' && url.startsWith('/api/cms/')) {
            const name = url.slice('/api/cms/'.length);
            if (!isCollection(name)) {
              sendJson(res, 404, { error: `未知集合: ${name}` });
              return;
            }
            const rawBody = await readBody(req);
            const parsed = JSON.parse(rawBody) as unknown;
            if (!Array.isArray(parsed)) {
              sendJson(res, 400, { error: 'Payload 必須為 JSON 陣列' });
              return;
            }

            const err = await validateReferences(
              dataDir,
              name,
              parsed as Record<string, unknown>[],
            );
            if (err) {
              sendJson(res, 422, { error: err });
              return;
            }

            const targetPath = path.join(dataDir, `${name}.json`);
            await fs.writeFile(targetPath, `${JSON.stringify(parsed, null, 2)}\n`, 'utf-8');
            sendJson(res, 200, { ok: true, collection: name, count: parsed.length });
            return;
          }

          sendJson(res, 405, { error: 'Method Not Allowed' });
        } catch (err) {
          sendJson(res, 500, {
            error: err instanceof Error ? err.message : String(err),
          });
        }
      });
    },
  };
}
