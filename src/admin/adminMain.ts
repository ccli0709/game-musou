import {
  CmsBundle,
  CmsCollectionKey,
  fetchCmsAll,
  saveCmsCollection,
} from './cmsClient.ts';
import { createMapCanvasEditor } from './MapCanvasEditor.ts';
import {
  generateRandomCharacters,
  generateRandomEnemies,
  generateRandomEvents,
  generateRandomMaps,
  generateRandomPassives,
  generateRandomStages,
  generateRandomStories,
  generateRandomWeapons,
} from './randomGenerator.ts';
import { createWaveTimelineEditor } from './WaveTimelineEditor.ts';

const DEFAULT_RANDOM_COUNTS: Record<CmsCollectionKey, number> = {
  characters: 4,
  enemies: 4,
  weapons: 6,
  passives: 6,
  events: 3,
  stories: 3,
  maps: 3,
  stages: 3,
};

const TABS: { key: CmsCollectionKey; label: string }[] = [
  { key: 'characters', label: '角色職業' },
  { key: 'enemies', label: '怪物庫' },
  { key: 'weapons', label: '武器與超武' },
  { key: 'passives', label: '被動道具' },
  { key: 'events', label: '戰場事件' },
  { key: 'stories', label: '劇情腳本' },
  { key: 'maps', label: '地圖設定' },
  { key: 'stages', label: '關卡編排' },
];

let bundle: CmsBundle | null = null;
let activeTab: CmsCollectionKey = 'enemies';

const tabsEl = document.getElementById('cms-tabs')!;
const mainEl = document.getElementById('cms-main')!;
const statusEl = document.getElementById('status-bar')!;

function setStatus(msg: string, kind: 'ok' | 'err' | 'none'): void {
  if (kind === 'none') {
    statusEl.className = '';
    statusEl.textContent = '';
    return;
  }
  statusEl.className = kind;
  statusEl.textContent = msg;
}

function renderTabs(): void {
  tabsEl.innerHTML = '';
  for (const t of TABS) {
    const btn = document.createElement('button');
    btn.className = t.key === activeTab ? 'tab active' : 'tab';
    btn.textContent = t.label;
    btn.addEventListener('click', () => {
      activeTab = t.key;
      setStatus('', 'none');
      renderTabs();
      renderContent();
    });
    tabsEl.appendChild(btn);
  }
}

function field(
  label: string,
  value: string | number,
  type: 'text' | 'number',
  onChange: (val: string) => void,
): HTMLLabelElement {
  const wrap = document.createElement('label');
  wrap.textContent = label;
  const input = document.createElement('input');
  input.type = type;
  if (type === 'number') input.step = 'any';
  input.value = String(value);
  input.addEventListener('input', () => onChange(input.value));
  wrap.appendChild(input);
  return wrap;
}

function selectField(
  label: string,
  value: string,
  options: { value: string; label: string }[],
  onChange: (val: string) => void,
): HTMLLabelElement {
  const wrap = document.createElement('label');
  wrap.textContent = label;
  const sel = document.createElement('select');
  for (const opt of options) {
    const o = document.createElement('option');
    o.value = opt.value;
    o.textContent = opt.label;
    if (opt.value === value) o.selected = true;
    sel.appendChild(o);
  }
  sel.addEventListener('change', () => onChange(sel.value));
  wrap.appendChild(sel);
  return wrap;
}

function renderContent(): void {
  if (!bundle) {
    mainEl.innerHTML = '<p style="color:#9ca3af">載入中...</p>';
    return;
  }
  mainEl.innerHTML = '';

  const toolbar = document.createElement('div');
  toolbar.className = 'toolbar';
  const title = document.createElement('h2');
  title.style.fontSize = '16px';
  title.textContent = `${TABS.find((t) => t.key === activeTab)?.label} (${bundle[activeTab].length} 筆)`;
  toolbar.appendChild(title);

  const actions = document.createElement('div');
  actions.style.display = 'flex';
  actions.style.gap = '8px';
  actions.style.alignItems = 'center';

  const countLabel = document.createElement('span');
  countLabel.style.fontSize = '12px';
  countLabel.style.color = '#9ca3af';
  countLabel.textContent = '生成數:';

  const countInput = document.createElement('input');
  countInput.type = 'number';
  countInput.min = '1';
  countInput.max = activeTab === 'weapons' || activeTab === 'passives' ? '6' : '20';
  countInput.style.width = '60px';
  countInput.value = String(DEFAULT_RANDOM_COUNTS[activeTab]);
  countInput.addEventListener('change', () => {
    DEFAULT_RANDOM_COUNTS[activeTab] = Math.max(1, Number(countInput.value) || 1);
  });

  const randBtn = document.createElement('button');
  randBtn.className = 'btn';
  randBtn.style.background = '#7c3aed';
  randBtn.style.borderColor = '#8b5cf6';
  randBtn.style.color = '#fff';
  randBtn.textContent = '隨機重新生成';
  randBtn.addEventListener('click', () => {
    const n = Math.max(1, Number(countInput.value) || DEFAULT_RANDOM_COUNTS[activeTab]);
    DEFAULT_RANDOM_COUNTS[activeTab] = n;
    regenerateTab(activeTab, n);
  });

  actions.append(countLabel, countInput, randBtn);

  if (activeTab !== 'weapons' && activeTab !== 'passives') {
    const addBtn = document.createElement('button');
    addBtn.className = 'btn primary';
    addBtn.textContent = '+ 新增項目';
    addBtn.addEventListener('click', () => addItem(activeTab));
    actions.appendChild(addBtn);
  }
  toolbar.appendChild(actions);
  mainEl.appendChild(toolbar);

  const list = document.createElement('div');
  list.className = 'card-list';

  if (activeTab === 'characters') renderCharacters(list);
  else if (activeTab === 'enemies') renderEnemies(list);
  else if (activeTab === 'weapons') renderWeapons(list);
  else if (activeTab === 'passives') renderPassives(list);
  else if (activeTab === 'events') renderEvents(list);
  else if (activeTab === 'stories') renderStories(list);
  else if (activeTab === 'maps') renderMaps(list);
  else if (activeTab === 'stages') renderStages(list);

  mainEl.appendChild(list);
}

function regenerateTab(key: CmsCollectionKey, count: number): void {
  if (!bundle) return;
  if (key === 'characters') bundle.characters = generateRandomCharacters(count, bundle);
  else if (key === 'enemies') bundle.enemies = generateRandomEnemies(count);
  else if (key === 'weapons') bundle.weapons = generateRandomWeapons(count, bundle);
  else if (key === 'passives') bundle.passives = generateRandomPassives(count);
  else if (key === 'events') bundle.events = generateRandomEvents(count);
  else if (key === 'stories') bundle.stories = generateRandomStories(count);
  else if (key === 'maps') bundle.maps = generateRandomMaps(count);
  else if (key === 'stages') bundle.stages = generateRandomStages(count, bundle);

  setStatus(
    `已隨機生成 ${bundle[key].length} 筆「${TABS.find((t) => t.key === key)?.label}」（尚未寫入檔案，確認後請點「儲存目前分頁」）`,
    'ok',
  );
  renderContent();
}

function addItem(key: CmsCollectionKey): void {
  if (!bundle) return;
  const ts = Date.now().toString(36).slice(-4);
  if (key === 'characters') {
    bundle.characters.push({
      id: `char_${ts}`,
      name: '新職業',
      title: '試作戰士',
      desc: '請編輯角色特色',
      unlockCost: 100,
      startWeapon: bundle.weapons[0]?.id ?? 'knife',
      tint: '#ffffff',
      moveSpeedBonus: 0,
      areaBonus: 0,
      cooldownBonus: 0,
      damageBonus: 0,
      xpBonus: 0,
      barrelDamageMult: 1,
      dashSlash: false,
    });
  } else if (key === 'enemies') {
    bundle.enemies.push({
      id: `mob_${ts}`,
      typeIndex: 0,
      name: '新怪物',
      baseHp: 40,
      baseSpeed: 105,
      radius: 12,
      knockbackResist: 0,
      xpValue: 12,
      flags: 0,
    });
  } else if (key === 'events') {
    bundle.events.push({
      id: `evt_${ts}`,
      name: '新戰場事件',
      triggerType: 'ON_TIME',
      triggerValue: 60,
      actionType: 'SPAWN_ELITE',
      payload: { count: 1, hpScale: 1.5 },
    });
  } else if (key === 'stories') {
    bundle.stories.push({
      id: `story_${ts}`,
      title: '新劇情對話',
      lines: [{ speaker: '指揮官', text: '注意前方敵軍動向！' }],
    });
  } else if (key === 'maps') {
    bundle.maps.push({
      id: `map_${ts}`,
      name: '新地圖主題',
      groundTint: '#ffffff',
      ambientColor: '#111418',
      arenaBounds: { halfW: 1400, halfH: 1000 },
      obstacles: [],
    });
  } else if (key === 'stages') {
    const firstMap = bundle.maps[0]?.id ?? '';
    const firstBoss = bundle.enemies.find((e) => (e.flags & 2) !== 0)?.id ?? bundle.enemies[0]?.id ?? '';
    bundle.stages.push({
      id: `stage_${ts}`,
      order: bundle.stages.length + 1,
      name: '新關卡',
      desc: '請編輯關卡敘述',
      mapId: firstMap,
      bossId: firstBoss,
      bossSpawnSec: 270,
      hpScale: 1.2,
      speedScale: 1.05,
      baseSoulReward: 150,
      eventIds: [],
      storyHooks: {},
      waveCurve: [
        {
          startSec: 0,
          endSec: 300,
          targetCount: 400,
          spawnInterval: 0.6,
          batchSize: 25,
          hpMult: 1.0,
          speedMult: 1.0,
          weights: [0.6, 0.25, 0.15],
        },
      ],
    });
  }
  renderContent();
}

function makeCard(titleText: string, onDelete?: () => void): { card: HTMLElement; grid: HTMLElement } {
  const card = document.createElement('div');
  card.className = 'item-card';
  const head = document.createElement('div');
  head.className = 'item-head';
  const strong = document.createElement('strong');
  strong.textContent = titleText;
  head.appendChild(strong);
  if (onDelete) {
    const del = document.createElement('button');
    del.className = 'btn danger';
    del.style.padding = '3px 10px';
    del.textContent = '刪除';
    del.addEventListener('click', onDelete);
    head.appendChild(del);
  }
  card.appendChild(head);
  const grid = document.createElement('div');
  grid.className = 'form-grid';
  card.appendChild(grid);
  return { card, grid };
}

function renderCharacters(list: HTMLElement): void {
  const weaponOpts = bundle!.weapons.map((w) => ({ value: w.id, label: `${w.name} (${w.id})` }));
  bundle!.characters.forEach((c, idx) => {
    const { card, grid } = makeCard(`${c.name} — ${c.title} (${c.id})`, () => {
      bundle!.characters.splice(idx, 1);
      renderContent();
    });
    grid.append(
      field('ID', c.id, 'text', (v) => (c.id = v)),
      field('名稱', c.name, 'text', (v) => (c.name = v)),
      field('稱號', c.title, 'text', (v) => (c.title = v)),
      selectField('初始武器', c.startWeapon, weaponOpts, (v) => {
        c.startWeapon = v as typeof c.startWeapon;
      }),
      field('解鎖魂晶 (0=免費)', c.unlockCost, 'number', (v) => (c.unlockCost = Number(v) || 0)),
      field('角色色調 (Hex)', c.tint, 'text', (v) => (c.tint = v)),
      field('移速加成 (0.15=+15%)', c.moveSpeedBonus, 'number', (v) => (c.moveSpeedBonus = Number(v) || 0)),
      field('範圍加成', c.areaBonus, 'number', (v) => (c.areaBonus = Number(v) || 0)),
      field('冷卻縮減 (0.15=-15%)', c.cooldownBonus, 'number', (v) => (c.cooldownBonus = Number(v) || 0)),
      field('傷害加成', c.damageBonus, 'number', (v) => (c.damageBonus = Number(v) || 0)),
      field('經驗加成', c.xpBonus, 'number', (v) => (c.xpBonus = Number(v) || 0)),
      field('炸藥桶增傷倍率', c.barrelDamageMult, 'number', (v) => (c.barrelDamageMult = Number(v) || 1)),
      selectField(
        '衝刺附帶劍氣',
        c.dashSlash ? '1' : '0',
        [
          { value: '0', label: '無' },
          { value: '1', label: '啟用' },
        ],
        (v) => (c.dashSlash = v === '1'),
      ),
      field('職業說明', c.desc, 'text', (v) => (c.desc = v)),
    );
    list.appendChild(card);
  });
}

function renderEnemies(list: HTMLElement): void {
  bundle!.enemies.forEach((e, idx) => {
    const { card, grid } = makeCard(`${e.name} (${e.id})`, () => {
      bundle!.enemies.splice(idx, 1);
      renderContent();
    });
    grid.append(
      field('ID', e.id, 'text', (v) => (e.id = v)),
      field('名稱', e.name, 'text', (v) => (e.name = v)),
      field('貼圖類型 (0..3)', e.typeIndex, 'number', (v) => (e.typeIndex = Number(v) || 0)),
      field('基礎 HP', e.baseHp, 'number', (v) => (e.baseHp = Number(v) || 1)),
      field('基礎移速', e.baseSpeed, 'number', (v) => (e.baseSpeed = Number(v) || 50)),
      field('碰撞半徑', e.radius, 'number', (v) => (e.radius = Number(v) || 10)),
      field('抗擊退 (0..1)', e.knockbackResist, 'number', (v) => (e.knockbackResist = Number(v) || 0)),
      field('經驗值', e.xpValue, 'number', (v) => (e.xpValue = Number(v) || 1)),
      field('Flags (0=普通,1=精英,2=Boss)', e.flags, 'number', (v) => (e.flags = Number(v) || 0)),
    );
    list.appendChild(card);
  });
}

function renderWeapons(list: HTMLElement): void {
  const passiveOpts = bundle!.passives.map((p) => ({ value: p.id, label: `${p.name} (${p.id})` }));
  bundle!.weapons.forEach((w) => {
    const { card, grid } = makeCard(`${w.name} (${w.id}) → 超武：${w.evoName}`);
    grid.append(
      field('名稱', w.name, 'text', (v) => (w.name = v)),
      field('簡稱', w.shortName, 'text', (v) => (w.shortName = v)),
      field('超武名稱', w.evoName, 'text', (v) => (w.evoName = v)),
      selectField('超武觸發被動', w.evoTriggerPassive, passiveOpts, (v) => {
        w.evoTriggerPassive = v as typeof w.evoTriggerPassive;
      }),
      field('解鎖描述', w.unlockDesc, 'text', (v) => (w.unlockDesc = v)),
      field('超武描述', w.evoDesc, 'text', (v) => (w.evoDesc = v)),
    );
    list.appendChild(card);
  });
}

function renderPassives(list: HTMLElement): void {
  bundle!.passives.forEach((p) => {
    const { card, grid } = makeCard(`${p.name} (${p.id})`);
    grid.append(
      field('名稱', p.name, 'text', (v) => (p.name = v)),
      field('簡稱', p.shortName, 'text', (v) => (p.shortName = v)),
      field('效果描述', p.desc, 'text', (v) => (p.desc = v)),
    );
    list.appendChild(card);
  });
}

function renderEvents(list: HTMLElement): void {
  bundle!.events.forEach((ev, idx) => {
    const { card, grid } = makeCard(`${ev.name} (${ev.id})`, () => {
      bundle!.events.splice(idx, 1);
      renderContent();
    });
    grid.append(
      field('ID', ev.id, 'text', (v) => (ev.id = v)),
      field('名稱', ev.name, 'text', (v) => (ev.name = v)),
      selectField(
        '觸發條件',
        ev.triggerType,
        [
          { value: 'ON_TIME', label: '時間到達 (秒)' },
          { value: 'ON_KILLS', label: '擊殺數到達' },
        ],
        (v) => (ev.triggerType = v as 'ON_TIME' | 'ON_KILLS'),
      ),
      field('觸發門檻數值', ev.triggerValue, 'number', (v) => (ev.triggerValue = Number(v) || 0)),
      selectField(
        '執行動作',
        ev.actionType,
        [
          { value: 'SPAWN_ELITE', label: '生成精英怪' },
          { value: 'RING_SIEGE', label: '圓環圍城 + 精英' },
          { value: 'DROP_MAGNET', label: '空投全圖磁鐵' },
        ],
        (v) => (ev.actionType = v as typeof ev.actionType),
      ),
      field('Payload JSON', JSON.stringify(ev.payload), 'text', (v) => {
        try {
          ev.payload = JSON.parse(v) as Record<string, number>;
        } catch {
          // keep previous valid JSON while typing
        }
      }),
    );
    list.appendChild(card);
  });
}

function renderStories(list: HTMLElement): void {
  bundle!.stories.forEach((st, idx) => {
    const { card, grid } = makeCard(`${st.title} (${st.id})`, () => {
      bundle!.stories.splice(idx, 1);
      renderContent();
    });
    grid.append(
      field('ID', st.id, 'text', (v) => (st.id = v)),
      field('劇情標題', st.title, 'text', (v) => (st.title = v)),
    );

    const sub = document.createElement('div');
    sub.className = 'sub-list';
    st.lines.forEach((line, lIdx) => {
      const row = document.createElement('div');
      row.className = 'line-row';

      const sp = document.createElement('input');
      sp.value = line.speaker;
      sp.placeholder = '說話者';
      sp.addEventListener('input', () => (line.speaker = sp.value));

      const tx = document.createElement('input');
      tx.value = line.text;
      tx.placeholder = '對話內容';
      tx.addEventListener('input', () => (line.text = tx.value));

      const delLine = document.createElement('button');
      delLine.className = 'btn danger';
      delLine.style.padding = '4px 8px';
      delLine.textContent = '×';
      delLine.addEventListener('click', () => {
        st.lines.splice(lIdx, 1);
        renderContent();
      });

      row.append(sp, tx, delLine);
      sub.appendChild(row);
    });

    const addLineBtn = document.createElement('button');
    addLineBtn.className = 'btn';
    addLineBtn.style.alignSelf = 'flex-start';
    addLineBtn.textContent = '+ 新增對話句';
    addLineBtn.addEventListener('click', () => {
      st.lines.push({ speaker: '指揮官', text: '' });
      renderContent();
    });
    sub.appendChild(addLineBtn);
    card.appendChild(sub);
    list.appendChild(card);
  });
}

function renderMaps(list: HTMLElement): void {
  bundle!.maps.forEach((m, idx) => {
    const { card, grid } = makeCard(`${m.name} (${m.id}) — 障礙物 ${m.obstacles.length} 個`, () => {
      bundle!.maps.splice(idx, 1);
      renderContent();
    });
    const headStrong = card.querySelector('.item-head strong')!;
    const refreshHead = () => {
      headStrong.textContent = `${m.name} (${m.id}) — 障礙物 ${m.obstacles.length} 個`;
    };
    const canvasEditor = createMapCanvasEditor(m, refreshHead);

    grid.append(
      field('ID', m.id, 'text', (v) => (m.id = v)),
      field('地圖名稱', m.name, 'text', (v) => {
        m.name = v;
        refreshHead();
      }),
      field('地面色調', m.groundTint, 'text', (v) => (m.groundTint = v)),
      field('環境背景色', m.ambientColor, 'text', (v) => (m.ambientColor = v)),
      field('邊界半寬 (0=無限)', m.arenaBounds?.halfW ?? 0, 'number', (v) => {
        const hw = Number(v) || 0;
        if (hw <= 0) m.arenaBounds = null;
        else m.arenaBounds = { halfW: hw, halfH: m.arenaBounds?.halfH ?? 1000 };
      }),
      field('邊界半高', m.arenaBounds?.halfH ?? 0, 'number', (v) => {
        const hh = Number(v) || 0;
        if (hh > 0 && m.arenaBounds) m.arenaBounds.halfH = hh;
      }),
    );
    card.appendChild(canvasEditor);
    list.appendChild(card);
  });
}

function renderStages(list: HTMLElement): void {
  const mapOpts = bundle!.maps.map((m) => ({ value: m.id, label: `${m.name} (${m.id})` }));
  const bossOpts = bundle!.enemies.map((e) => ({ value: e.id, label: `${e.name} (${e.id})` }));
  const storyOpts = [
    { value: '', label: '(無)' },
    ...bundle!.stories.map((st) => ({ value: st.id, label: `${st.title} (${st.id})` })),
  ];

  bundle!.stages.forEach((s, idx) => {
    const { card, grid } = makeCard(`#${s.order} ${s.name} (${s.id})`, () => {
      bundle!.stages.splice(idx, 1);
      renderContent();
    });
    grid.append(
      field('ID', s.id, 'text', (v) => (s.id = v)),
      field('順序 Order', s.order, 'number', (v) => (s.order = Number(v) || 1)),
      field('關卡名稱', s.name, 'text', (v) => (s.name = v)),
      selectField('使用地圖', s.mapId, mapOpts, (v) => (s.mapId = v)),
      selectField('關底 Boss', s.bossId, bossOpts, (v) => (s.bossId = v)),
      field('Boss 登場秒數', s.bossSpawnSec, 'number', (v) => (s.bossSpawnSec = Number(v) || 270)),
      field('HP 倍率', s.hpScale, 'number', (v) => (s.hpScale = Number(v) || 1)),
      field('移速倍率', s.speedScale, 'number', (v) => (s.speedScale = Number(v) || 1)),
      field('基礎魂晶獎勵', s.baseSoulReward, 'number', (v) => (s.baseSoulReward = Number(v) || 100)),
      selectField('開戰劇情', s.storyHooks?.onStart ?? '', storyOpts, (v) => {
        s.storyHooks = { ...s.storyHooks, onStart: v || undefined };
      }),
      selectField('Boss 劇情', s.storyHooks?.onBossSpawn ?? '', storyOpts, (v) => {
        s.storyHooks = { ...s.storyHooks, onBossSpawn: v || undefined };
      }),
      selectField('通關劇情', s.storyHooks?.onVictory ?? '', storyOpts, (v) => {
        s.storyHooks = { ...s.storyHooks, onVictory: v || undefined };
      }),
      field('事件 ID (逗號分隔)', s.eventIds.join(', '), 'text', (v) => {
        s.eventIds = v
          .split(',')
          .map((x) => x.trim())
          .filter(Boolean);
      }),
    );

    card.appendChild(createWaveTimelineEditor(s, bundle!.events));

    const testBar = document.createElement('div');
    testBar.style.display = 'flex';
    testBar.style.gap = '8px';
    testBar.style.alignItems = 'center';
    testBar.style.marginTop = '10px';

    const diffSel = document.createElement('select');
    diffSel.innerHTML = `
      <option value="NORMAL">普通 (1.0x)</option>
      <option value="HARD">困難 (1.6x)</option>
      <option value="HELL">煉獄 (2.5x)</option>
    `;

    const testLink = document.createElement('a');
    testLink.className = 'btn primary';
    testLink.target = '_blank';
    const updateHref = () => {
      testLink.href = `./index.html?stage=${encodeURIComponent(s.id)}&diff=${diffSel.value}`;
    };
    diffSel.addEventListener('change', updateHref);
    updateHref();
    testLink.textContent = '▶ 在新分頁啟動試玩';

    testBar.append(diffSel, testLink);
    card.appendChild(testBar);

    list.appendChild(card);
  });
}

async function init(): Promise<void> {
  renderTabs();
  try {
    bundle = await fetchCmsAll();
    renderContent();
  } catch (err) {
    setStatus(err instanceof Error ? err.message : String(err), 'err');
  }
}

document.getElementById('btn-reload')?.addEventListener('click', () => {
  setStatus('', 'none');
  void init();
});

document.getElementById('btn-save')?.addEventListener('click', async () => {
  if (!bundle) return;
  try {
    const res = await saveCmsCollection(activeTab, bundle[activeTab]);
    setStatus(`已成功儲存 ${activeTab}.json（共 ${res.count} 筆）`, 'ok');
  } catch (err) {
    setStatus(err instanceof Error ? err.message : String(err), 'err');
  }
});

void init();
