import {
  DIFFICULTY_MAP,
  DifficultyTier,
  getTalentCost,
  isDifficultyUnlocked,
  META_TALENTS,
  MetaSaveData,
  saveMetaSave,
} from '../core/MetaSave.ts';
import { CharacterConfig, GameContentBundle, StageConfig } from '../data/types.ts';

export class LobbyModal {
  private readonly backdrop = document.getElementById('lobby-modal')!;
  private readonly soulsEl = document.getElementById('lobby-souls')!;
  private readonly charListEl = document.getElementById('lobby-chars')!;
  private readonly stageListEl = document.getElementById('lobby-stages')!;
  private readonly diffBarEl = document.getElementById('lobby-diffs')!;
  private readonly talentListEl = document.getElementById('lobby-talents')!;
  private readonly leaderboardEl = document.getElementById('lobby-leaderboard')!;
  private readonly startBtn = document.getElementById('btn-start-stage')!;

  private selectedStageId = '';
  private selectedDiff: DifficultyTier = 'NORMAL';
  private content: GameContentBundle | null = null;
  private save: MetaSaveData | null = null;
  private onLaunch:
    | ((stage: StageConfig, diff: DifficultyTier, char: CharacterConfig) => void)
    | null = null;

  constructor() {
    this.startBtn.addEventListener('click', () => {
      if (!this.content || !this.save || !this.onLaunch) return;
      const stage = this.content.stageById[this.selectedStageId] ?? this.content.stages[0];
      const char =
        this.content.characterById[this.save.selectedCharacterId] ??
        this.content.characters[0];
      if (!stage || !char) return;
      this.hide();
      this.onLaunch(stage, this.selectedDiff, char);
    });
  }

  show(
    content: GameContentBundle,
    save: MetaSaveData,
    onLaunch: (stage: StageConfig, diff: DifficultyTier, char: CharacterConfig) => void,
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
    if (!content.characterById[save.selectedCharacterId] && content.characters[0]) {
      save.selectedCharacterId = content.characters[0].id;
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

    // 0. Render Characters
    this.charListEl.innerHTML = '';
    for (const c of content.characters) {
      const unlocked =
        c.unlockCost <= 0 || save.unlockedCharacters.includes(c.id);
      const isSelected = save.selectedCharacterId === c.id;
      const card = document.createElement('button');
      card.className = 'stage-card';
      if (isSelected) card.classList.add('active');
      card.style.padding = '9px 11px';

      const badgeText = unlocked
        ? isSelected
          ? '出擊中'
          : '已解鎖'
        : `${c.unlockCost} 魂晶`;
      const badgeColor = unlocked ? '#7dd3fc' : '#fde047';

      card.innerHTML = `
        <div class="card-head">
          <strong style="font-size:13px;color:${c.tint === '#ffffff' ? '#e6edf3' : c.tint}">${c.name} <span style="font-size:11px;opacity:0.75">(${c.title})</span></strong>
          <span class="card-badge" style="color:${badgeColor}">${badgeText}</span>
        </div>
        <div style="font-size:11px;color:#9ca3af;margin-top:4px;line-height:1.35">${c.desc}</div>
      `;

      card.addEventListener('click', () => {
        if (unlocked) {
          save.selectedCharacterId = c.id;
          saveMetaSave(save);
          this.render();
        } else if (save.souls >= c.unlockCost) {
          save.souls -= c.unlockCost;
          save.unlockedCharacters.push(c.id);
          save.selectedCharacterId = c.id;
          saveMetaSave(save);
          this.render();
        }
      });
      this.charListEl.appendChild(card);
    }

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

    // 4. Render Endless Leaderboard
    if (save.endlessRecords.length === 0) {
      this.leaderboardEl.innerHTML =
        '<div style="color:#6b7280;text-align:center">尚無無盡深淵紀錄（通關任一關卡後即可挑戰）</div>';
    } else {
      this.leaderboardEl.innerHTML = save.endlessRecords
        .map((rec, i) => {
          const min = String(Math.floor(rec.timeSec / 60)).padStart(2, '0');
          const sec = String(rec.timeSec % 60).padStart(2, '0');
          return `
            <div style="display:flex;justify-content:space-between;align-items:center;padding-bottom:6px;border-bottom:1px solid rgba(255,255,255,0.06)">
              <span><strong style="color:#fde047">#${i + 1}</strong> ${rec.charName} ・ ${rec.stageName}</span>
              <span style="color:#fca5a5"><strong>${rec.kills.toLocaleString()}</strong> 殺 (${min}:${sec})</span>
            </div>
          `;
        })
        .join('');
    }
  }
}
