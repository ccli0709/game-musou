import { AutoUpgradeMode } from '../core/GameState.ts';
import { UpgradeChoice } from '../systems/UpgradeSystem.ts';

export class LevelUpModal {
  private readonly backdrop = document.getElementById('levelup-modal')!;
  private readonly titleEl = document.getElementById('levelup-title')!;
  private readonly subEl = document.getElementById('levelup-sub')!;
  private readonly cardsEl = document.getElementById('levelup-cards')!;
  private readonly closeWrapEl = document.getElementById('levelup-close-wrap')!;
  private readonly closeBtn = document.getElementById('btn-levelup-close')!;
  private readonly chkRandom = document.getElementById('chk-auto-random') as HTMLInputElement;
  private readonly chkSmart = document.getElementById('chk-auto-smart') as HTMLInputElement;

  private currentChoices: UpgradeChoice[] = [];
  private onSelect: ((choice: UpgradeChoice) => void) | null = null;
  private onModeChange: ((mode: AutoUpgradeMode) => void) | null = null;
  private onSettingsClose: (() => void) | null = null;
  private isSettingsOnly = false;

  constructor() {
    window.addEventListener('keydown', this.onKeyDown);

    this.chkRandom.addEventListener('change', () => {
      if (this.chkRandom.checked) {
        this.chkSmart.checked = false;
        this.onModeChange?.('random');
      } else {
        this.onModeChange?.('manual');
      }
    });

    this.chkSmart.addEventListener('change', () => {
      if (this.chkSmart.checked) {
        this.chkRandom.checked = false;
        this.onModeChange?.('smart');
      } else {
        this.onModeChange?.('manual');
      }
    });

    this.closeBtn.addEventListener('click', () => {
      if (this.isSettingsOnly) {
        const cb = this.onSettingsClose;
        this.hide();
        cb?.();
      }
    });
  }

  isOpen(): boolean {
    return this.backdrop.classList.contains('open');
  }

  syncCheckboxes(mode: AutoUpgradeMode): void {
    this.chkRandom.checked = mode === 'random';
    this.chkSmart.checked = mode === 'smart';
  }

  show(
    choices: UpgradeChoice[],
    mode: AutoUpgradeMode,
    onSelect: (choice: UpgradeChoice) => void,
    onModeChange: (newMode: AutoUpgradeMode) => void,
  ): void {
    this.isSettingsOnly = false;
    this.currentChoices = choices;
    this.onSelect = onSelect;
    this.onModeChange = onModeChange;
    this.onSettingsClose = null;

    this.titleEl.textContent = 'LEVEL UP!';
    this.subEl.textContent = '選擇一項強化（點擊卡片或按鍵盤 1 / 2 / 3，按 [C] 可隨時開啟此設定）';
    this.closeWrapEl.style.display = 'none';
    this.syncCheckboxes(mode);
    this.cardsEl.innerHTML = '';

    choices.forEach((choice, idx) => {
      const btn = document.createElement('button');
      btn.className =
        choice.category === 'EVOLUTION' ? 'upgrade-card evo-card' : 'upgrade-card';
      const badgeClass =
        choice.category === 'EVOLUTION'
          ? 'card-badge evo'
          : choice.category === 'PASSIVE'
            ? 'card-badge passive'
            : 'card-badge';
      btn.innerHTML = `
        <div class="card-head">
          <span class="${badgeClass}">${choice.category}</span>
          <span style="font-size:12px;font-weight:700;color:#fef08a">${choice.levelLabel}</span>
        </div>
        <div class="card-name">${choice.title}</div>
        <div class="card-desc">${choice.description}</div>
        <div class="card-key">按 [${idx + 1}] 選擇</div>
      `;
      btn.addEventListener('click', () => this.pick(idx));
      this.cardsEl.appendChild(btn);
    });

    this.backdrop.classList.add('open');
  }

  showSettings(
    mode: AutoUpgradeMode,
    onModeChange: (newMode: AutoUpgradeMode) => void,
    onClose: () => void,
  ): void {
    this.isSettingsOnly = true;
    this.currentChoices = [];
    this.onSelect = null;
    this.onModeChange = onModeChange;
    this.onSettingsClose = onClose;

    this.titleEl.textContent = '技能升級模式設定';
    this.subEl.textContent = '取消勾選即可恢復「升級時手動三選一」';
    this.cardsEl.innerHTML = '';
    this.closeWrapEl.style.display = 'block';
    this.syncCheckboxes(mode);
    this.backdrop.classList.add('open');
  }

  hide(): void {
    this.backdrop.classList.remove('open');
    this.currentChoices = [];
    this.onSelect = null;
    this.onSettingsClose = null;
    this.isSettingsOnly = false;
  }

  private pick(idx: number): void {
    if (this.isSettingsOnly) return;
    const choice = this.currentChoices[idx];
    const cb = this.onSelect;
    if (!choice || !cb) return;
    this.hide();
    cb(choice);
  }

  private readonly onKeyDown = (e: KeyboardEvent): void => {
    if (!this.backdrop.classList.contains('open') || this.isSettingsOnly) return;
    if (e.key === '1') this.pick(0);
    else if (e.key === '2') this.pick(1);
    else if (e.key === '3') this.pick(2);
  };
}
