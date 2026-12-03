import { UpgradeChoice } from '../systems/UpgradeSystem.ts';

export class LevelUpModal {
  private readonly backdrop = document.getElementById('levelup-modal')!;
  private readonly cardsEl = document.getElementById('levelup-cards')!;
  private currentChoices: UpgradeChoice[] = [];
  private onSelect: ((choice: UpgradeChoice) => void) | null = null;

  constructor() {
    window.addEventListener('keydown', this.onKeyDown);
  }

  show(choices: UpgradeChoice[], onSelect: (choice: UpgradeChoice) => void): void {
    this.currentChoices = choices;
    this.onSelect = onSelect;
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

  hide(): void {
    this.backdrop.classList.remove('open');
    this.currentChoices = [];
    this.onSelect = null;
  }

  private pick(idx: number): void {
    const choice = this.currentChoices[idx];
    const cb = this.onSelect;
    if (!choice || !cb) return;
    this.hide();
    cb(choice);
  }

  private readonly onKeyDown = (e: KeyboardEvent): void => {
    if (!this.backdrop.classList.contains('open')) return;
    if (e.key === '1') this.pick(0);
    else if (e.key === '2') this.pick(1);
    else if (e.key === '3') this.pick(2);
  };
}
