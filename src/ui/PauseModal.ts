import {
  DMG_SRC_BOMB,
  DMG_SRC_BOOMERANG,
  DMG_SRC_HAZARD,
  DMG_SRC_KNIFE,
  DMG_SRC_LIGHTNING,
  DMG_SRC_MUSOU,
  DMG_SRC_ORBIT,
  DMG_SRC_WHIP,
  PlayerBuild,
  WEAPON_ID_TO_SRC,
} from '../core/GameState.ts';
import { DifficultyConfig } from '../core/MetaSave.ts';
import {
  CharacterConfig,
  GameContentBundle,
  MapConfig,
  MapObstacleKind,
  StageConfig,
} from '../data/types.ts';
import { WEAPON_DEFS, WEAPON_IDS } from '../data/weapons.ts';
import { PlayerState } from '../systems/MovementSystem.ts';

const OBSTACLE_INFO: Record<MapObstacleKind, { name: string; desc: string; color: string }> = {
  pillar: { name: '石柱', desc: '阻擋移動與低空投射物（可掩護躲法師彈幕 / 撞暈衝鋒怪）', color: '#94a3b8' },
  pit: { name: '深水池', desc: '可通過；移速降至 1/3，無雙衰減 3 倍（滿槽觸水變 80%）', color: '#38bdf8' },
  barrel: { name: '炸藥桶', desc: '擋人擋彈；打爆點燃引線後 1s 持續爆破（敵我皆傷），8s 後重生', color: '#f87171' },
  poison_swamp: { name: '毒沼澤', desc: '可通過；移速 -30% 並持續中毒扣血（敵我皆傷，衝刺免疫）', color: '#a3e635' },
  spikes: { name: '尖刺地', desc: '可通過；高頻穿刺傷害與微幅擊退（敵我皆傷，衝刺免疫）', color: '#fca5a5' },
  ice: { name: '滑行冰面', desc: '可通過；移速 +35% 並帶慣性滑行', color: '#7dd3fc' },
  lava: { name: '間歇熔岩', desc: '可通過；隨時冒火星，每 4s 週期噴發高傷與 Fake-Z 擊飛（敵我皆傷）', color: '#fb923c' },
  heal_zone: { name: '靈脈回復陣', desc: '可通過；主角站立其中每秒回復 8 HP', color: '#4ade80' },
  wind_boost: { name: '加速風場', desc: '可通過；踩入獲得 1.5s +60% 移速衝刺', color: '#2dd4bf' },
};

export interface DpsRow {
  label: string;
  sub: string;
  damage: number;
  dps: number;
  color: string;
}

export function buildDpsRows(build: PlayerBuild, elapsedSec: number): DpsRow[] {
  const sec = Math.max(1, elapsedSec);
  const rows: DpsRow[] = [];

  for (const wId of WEAPON_IDS) {
    const lv = build.weapons[wId];
    const dmg = build.damageStats[WEAPON_ID_TO_SRC[wId]];
    if (lv <= 0 && dmg <= 0) continue;
    const def = WEAPON_DEFS[wId];
    const isEvo = lv >= 6;
    rows.push({
      label: isEvo ? `★ ${def.evoName}` : def.name,
      sub: isEvo ? 'EVO' : `Lv.${lv}`,
      damage: Math.round(dmg),
      dps: dmg / sec,
      color: isEvo ? '#facc15' : '#38bdf8',
    });
  }

  const musouDmg = build.damageStats[DMG_SRC_MUSOU];
  if (musouDmg > 0) {
    rows.push({
      label: '無雙亂舞 / 劍氣',
      sub: '主動',
      damage: Math.round(musouDmg),
      dps: musouDmg / sec,
      color: '#fde047',
    });
  }

  const hazardDmg = build.damageStats[DMG_SRC_HAZARD];
  if (hazardDmg > 0) {
    rows.push({
      label: '地形 / 炸藥桶',
      sub: '環境',
      damage: Math.round(hazardDmg),
      dps: hazardDmg / sec,
      color: '#fb923c',
    });
  }

  rows.sort((a, b) => b.damage - a.damage);
  return rows;
}

export function renderDpsBarsHtml(build: PlayerBuild, elapsedSec: number): string {
  const rows = buildDpsRows(build, elapsedSec);
  const total = rows.reduce((acc, r) => acc + r.damage, 0);
  if (total <= 0) {
    return '<div style="font-size:12px;color:#6b7280;text-align:center">尚無傷害紀錄</div>';
  }

  return rows
    .map((r) => {
      const pct = (r.damage / total) * 100;
      return `
        <div style="margin-bottom:8px;text-align:left">
          <div style="display:flex;justify-content:space-between;font-size:12px;margin-bottom:3px">
            <span><strong style="color:${r.color}">${r.label}</strong> <span style="opacity:0.7">(${r.sub})</span></span>
            <span>${r.damage.toLocaleString()} (${r.dps.toFixed(1)}/s ・ ${pct.toFixed(1)}%)</span>
          </div>
          <div style="height:7px;background:#27272a;border-radius:99px;overflow:hidden">
            <div style="height:100%;width:${pct.toFixed(1)}%;background:${r.color}"></div>
          </div>
        </div>
      `;
    })
    .join('');
}

function estimateWeaponBaseDamage(wId: keyof PlayerBuild['weapons'], lv: number): number {
  const isEvo = lv >= 6;
  switch (wId) {
    case 'knife':
      return isEvo ? 38 : 22 + (lv - 1) * 6;
    case 'bomb':
      return isEvo ? 95 : 44 + (lv - 1) * 14;
    case 'orbit':
      return isEvo ? 36 : 18 + (lv - 1) * 6;
    case 'whip':
      return isEvo ? 68 : 34 + (lv - 1) * 10;
    case 'lightning':
      return isEvo ? 75 : 38 + (lv - 1) * 11;
    case 'boomerang':
      return isEvo ? 65 : 32 + (lv - 1) * 10;
  }
}

export class PauseModal {
  private readonly backdrop = document.getElementById('pause-modal')!;
  private readonly subEl = document.getElementById('pause-sub')!;
  private readonly weaponsEl = document.getElementById('pause-weapons')!;
  private readonly enemiesEl = document.getElementById('pause-enemies')!;
  private readonly obstaclesEl = document.getElementById('pause-obstacles')!;
  private readonly resumeBtn = document.getElementById('btn-pause-resume')!;

  constructor(onResume: () => void) {
    this.resumeBtn.addEventListener('click', onResume);
  }

  show(
    player: PlayerState,
    build: PlayerBuild,
    char: CharacterConfig,
    stage: StageConfig,
    map: MapConfig,
    diff: DifficultyConfig,
    content: GameContentBundle,
    elapsed: number,
  ): void {
    this.subEl.textContent = `${stage.name} (${diff.label}) ・ 地圖：${map.name} ・ 角色：${char.name} (${char.title})`;

    // 1. Weapons & Player Stats
    const statHeader = `
      <div style="display:grid;grid-template-columns:repeat(2,1fr);gap:6px;font-size:12px;background:#0d1117;padding:8px 10px;border-radius:8px;margin-bottom:8px;border:1px solid rgba(255,255,255,0.08)">
        <div>傷害倍率: <strong style="color:#f87171">${(build.damageMult * 100).toFixed(0)}%</strong></div>
        <div>冷卻縮減: <strong style="color:#7dd3fc">${((1 - build.cooldownMult) * 100).toFixed(0)}%</strong></div>
        <div>範圍倍率: <strong style="color:#fbbf24">${(build.areaMult * 100).toFixed(0)}%</strong></div>
        <div>移動速度: <strong style="color:#4ade80">${Math.round(player.speed)} px/s</strong></div>
      </div>
    `;

    const sec = Math.max(1, elapsed);
    const weaponRows = WEAPON_IDS.filter((id) => build.weapons[id] > 0)
      .map((id) => {
        const lv = build.weapons[id];
        const def = WEAPON_DEFS[id];
        const isEvo = lv >= 6;
        const hitDmg = Math.round(estimateWeaponBaseDamage(id, lv) * build.damageMult);
        const totalDmg = Math.round(build.damageStats[WEAPON_ID_TO_SRC[id]]);
        return `
          <div style="padding:7px 9px;background:#0d1117;border-radius:6px;border:1px solid ${isEvo ? 'rgba(250,204,21,0.45)' : 'rgba(255,255,255,0.08)'};margin-bottom:6px;font-size:12px">
            <div style="display:flex;justify-content:space-between">
              <strong style="color:${isEvo ? '#fde047' : '#7dd3fc'}">${isEvo ? `★ ${def.evoName}` : def.name} (${isEvo ? 'EVO' : `Lv.${lv}`})</strong>
              <span>單擊 ~${hitDmg}</span>
            </div>
            <div style="font-size:11px;color:#9ca3af;margin-top:2px">
              累計傷害：${totalDmg.toLocaleString()} (${(totalDmg / sec).toFixed(1)} DPS)
            </div>
          </div>
        `;
      })
      .join('');

    this.weaponsEl.innerHTML = statHeader + weaponRows;

    // 2. Map Enemies (with stage & difficulty scaling)
    const hpScale = stage.hpScale * diff.hpMult;
    const spdScale = stage.speedScale * diff.speedMult;

    const enemyCards = content.enemies
      .map((e) => {
        const isBoss = (e.flags & 2) !== 0;
        const scaledHp = Math.round(e.baseHp * hpScale);
        const scaledSpd = Math.round(e.baseSpeed * spdScale);
        return `
          <div style="padding:7px 9px;background:#0d1117;border-radius:6px;border:1px solid rgba(255,255,255,0.08);margin-bottom:6px;font-size:12px">
            <div style="display:flex;justify-content:space-between">
              <strong style="color:${isBoss ? '#f87171' : '#e6edf3'}">${e.name}${isBoss ? ' [BOSS]' : ''}</strong>
              <span style="color:#fca5a5">HP ~${scaledHp.toLocaleString()}</span>
            </div>
            <div style="font-size:11px;color:#9ca3af;margin-top:2px">
              移速 ${scaledSpd} ・ 抗擊退 ${Math.round(e.knockbackResist * 100)}% ・ 經驗 ${e.xpValue}
            </div>
          </div>
        `;
      })
      .join('');

    const aiNote = `
      <div style="padding:7px 9px;background:rgba(251,146,60,0.08);border-radius:6px;border:1px solid rgba(251,146,60,0.3);font-size:11px;color:#fdba74;line-height:1.45">
        <strong>進階 AI 變體 (12s 後隨機出現)：</strong><br/>
        • 橘色衝鋒怪：蓄力紅線衝撞，撞石柱暈眩 1.6s / 撞爆桶引爆<br/>
        • 紫色法師：遠程發射慢速敵彈，可用石柱遮擋
      </div>
    `;
    this.enemiesEl.innerHTML = enemyCards + aiNote;

    // 3. Map Obstacles & Hazards
    const counts = new Map<MapObstacleKind, number>();
    for (const obs of map.obstacles) {
      const k = obs.kind ?? 'pillar';
      counts.set(k, (counts.get(k) ?? 0) + 1);
    }

    if (counts.size === 0) {
      this.obstaclesEl.innerHTML =
        '<div style="font-size:12px;color:#6b7280">本地圖無障礙物或特殊地形</div>';
    } else {
      const rows: string[] = [];
      for (const [k, cnt] of counts.entries()) {
        const info = OBSTACLE_INFO[k];
        rows.push(`
          <div style="padding:7px 9px;background:#0d1117;border-radius:6px;border:1px solid rgba(255,255,255,0.08);margin-bottom:6px;font-size:12px">
            <div style="display:flex;justify-content:space-between">
              <strong style="color:${info.color}">${info.name}</strong>
              <span style="color:#cbd5e1">x ${cnt}</span>
            </div>
            <div style="font-size:11px;color:#9ca3af;margin-top:2px">${info.desc}</div>
          </div>
        `);
      }
      this.obstaclesEl.innerHTML = rows.join('');
    }

    this.backdrop.classList.add('open');
  }

  hide(): void {
    this.backdrop.classList.remove('open');
  }
}

export { DMG_SRC_BOMB, DMG_SRC_BOOMERANG, DMG_SRC_KNIFE, DMG_SRC_LIGHTNING, DMG_SRC_ORBIT, DMG_SRC_WHIP };
