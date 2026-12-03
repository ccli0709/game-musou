import {
  DIFFICULTY_MAP,
  DifficultyTier,
  getTalentCost,
  isDifficultyUnlocked,
  META_TALENTS,
  MetaSaveData,
  saveMetaSave,
} from '../core/MetaSave.ts';
import { GameContentBundle, StageConfig } from '../data/types.ts';

export class LobbyModal {
  private readonly backdrop = document.getElementById('lobby-modal')!;
  private readonly soulsEl = document.getElementById('lobby-souls')!;
  private readonly stageListEl = document.getElementById('lobby-stages')!;
  private readonly diffBarEl = document.getElementById('lobby-diffs')!;
  private readonly talentListEl = document.getElementById('lobby-talents')!;
  private readonly startBtn = document.getElementById('btn-start-stage')!;

  private selectedStageId = '';
  private selectedDiff: DifficultyTier = 'NORMAL';
  private content: GameContentBundle | null = null;
  private save: MetaSaveData | null = null;
  private onLaunch: ((stage: StageConfig, diff: DifficultyTier) => void) | null = null;

  constructor() {
    this.startBtn.addEventListener('click', () => {
      if (!this.content || !this.onLaunch) return;
      const stage = this.content.stageById[this.selectedStageId] ?? this.content.stages[0];
      if (!stage) return;
      this.hide();
      this.onLaunch(stage, this.selectedDiff);
    });
  }

  show(
    content: GameContentBundle,
    save: MetaSaveData,
    onLaunch: (stage: StageConfig, diff: DifficultyTier) => void,
  ): void {
    this.content = content;
    this.save = save;
    this.onLaunch = onLaunch;

    if (!this.selectedStageId || !content.stageById[this.selectedStageId]) {
      this.selectedStageId = content.stages[0]?.id ?? '';
    }
    if (!isDifficultyUnlocked(save, this.selectedStageId, this.selectedDiff)) {
      this.selectedDiff = 'NORMAL';
    }

    this.render();
    this.backdrop.classList.add('open');
  }

  hide(): void {
    this.backdrop.classList.remove('open');
  }

  private render(): void {
    if (!this.content || !this.save) return;
    const save = this.save;
    const content = this.content;

    this.soulsEl.textContent = String(save.souls);

    // 1. Render stages
    this.stageListEl.innerHTML = '';
    for (const stage of content.stages) {
      const unlocked = stage.order <= save.unlockedOrder;
      const cleared = save.clearedDiffs[stage.id] ?? [];
      const card = document.createElement('button');
      card.className = 'stage-card';
      if (stage.id === this.selectedStageId) card.classList.add('active');
      if (!unlocked) card.disabled = true;

      const mapName = content.mapById[stage.mapId]?.name ?? stage.mapId;
      const badge = !unlocked
        ? '未解鎖'
        : cleared.length > 0
          ? `已通關 (${cleared.join('/')})`
          : 'NEW';

      card.innerHTML = `
        <div class="card-head">
          <strong style="font-size:15px">${stage.name}</strong>
          <span class="card-badge">${badge}</span>
        </div>
        <div style="font-size:12px;color:#9ca3af;margin-top:4px">${stage.desc}</div>
        <div style="font-size:11px;color:#7dd3fc;margin-top:6px">
          地圖：${mapName} ・ 敵人強度 ${stage.hpScale}x ・ 獎勵 ${stage.baseSoulReward} 魂晶
        </div>
      `;
      card.addEventListener('click', () => {
        this.selectedStageId = stage.id;
        if (!isDifficultyUnlocked(save, stage.id, this.selectedDiff)) {
          this.selectedDiff = 'NORMAL';
        }
        this.render();
      });
      this.stageListEl.appendChild(card);
    }

    // 2. Render difficulty selector
    this.diffBarEl.innerHTML = '';
    const tiers: DifficultyTier[] = ['NORMAL', 'HARD', 'HELL'];
    for (const tier of tiers) {
      const cfg = DIFFICULTY_MAP[tier];
      const unlocked = isDifficultyUnlocked(save, this.selectedStageId, tier);
      const btn = document.createElement('button');
      btn.className = 'diff-btn';
      if (tier === this.selectedDiff) btn.classList.add('active');
      if (!unlocked) btn.disabled = true;
      btn.style.borderColor = tier === this.selectedDiff ? cfg.color : '';
      btn.innerHTML = `
        <span style="color:${cfg.color};font-weight:700">${cfg.label}</span>
        <span style="font-size:11px;opacity:0.8">HP ${cfg.hpMult}x / 魂晶 ${cfg.rewardMult}x</span>
      `;
      btn.addEventListener('click', () => {
        this.selectedDiff = tier;
        this.render();
      });
      this.diffBarEl.appendChild(btn);
    }

    // 3. Render meta talents
    this.talentListEl.innerHTML = '';
    for (const def of META_TALENTS) {
      const lv = save.talents[def.id];
      const isMax = lv >= def.maxLevel;
      const cost = getTalentCost(def, lv);
      const canBuy = !isMax && save.souls >= cost;

      const row = document.createElement('div');
      row.className = 'talent-row';
      row.innerHTML = `
        <div>
          <div style="font-size:13px;font-weight:700">${def.name} <span style="color:#fde047">Lv.${lv}/${def.maxLevel}</span></div>
          <div style="font-size:11px;color:#9ca3af">${def.desc}</div>
        </div>
        <button class="talent-buy" ${canBuy ? '' : 'disabled'}>
          ${isMax ? 'MAX' : `${cost} 魂晶`}
        </button>
      `;
      row.querySelector('button')?.addEventListener('click', () => {
        if (!canBuy) return;
        save.souls -= cost;
        save.talents[def.id] = lv + 1;
        saveMetaSave(save);
        this.render();
      });
      this.talentListEl.appendChild(row);
    }
  }
}
