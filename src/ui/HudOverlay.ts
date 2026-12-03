import { PlayerBuild } from '../core/GameState.ts';
import { PlayerState } from '../systems/MovementSystem.ts';

export class HudOverlay {
  private readonly fpsEl = document.getElementById('stat-fps')!;
  private readonly enemiesEl = document.getElementById('stat-enemies')!;
  private readonly killsEl = document.getElementById('stat-kills')!;
  private readonly hpEl = document.getElementById('stat-hp')!;
  private readonly hpFillEl = document.getElementById('hp-bar-fill')!;
  private readonly xpFillEl = document.getElementById('xp-bar-fill')!;
  private readonly levelEl = document.getElementById('stat-level')!;
  private readonly timerEl = document.getElementById('stat-timer')!;
  private readonly simEl = document.getElementById('stat-sim')!;
  private readonly renderEl = document.getElementById('stat-render')!;

  updateFast(player: PlayerState, build: PlayerBuild, elapsedSec: number): void {
    const hpPct = Math.max(0, Math.min(100, (player.hp / player.maxHp) * 100));
    this.hpFillEl.style.width = `${hpPct.toFixed(1)}%`;
    this.hpEl.textContent = `${Math.ceil(player.hp)}/${player.maxHp}`;
    this.killsEl.textContent = String(player.kills);

    const xpPct = Math.max(0, Math.min(100, (build.xp / build.nextLevelXp) * 100));
    this.xpFillEl.style.width = `${xpPct.toFixed(1)}%`;
    this.levelEl.textContent = `LV. ${build.level}`;

    const totalSec = Math.floor(elapsedSec);
    const min = String(Math.floor(totalSec / 60)).padStart(2, '0');
    const sec = String(totalSec % 60).padStart(2, '0');
    this.timerEl.textContent = `${min}:${sec}`;
  }

  updatePerf(fps: number, enemyCount: number, simMs: number, renderMs: number): void {
    this.fpsEl.textContent = String(fps);
    this.enemiesEl.textContent = String(enemyCount);
    this.simEl.textContent = simMs.toFixed(2);
    this.renderEl.textContent = renderMs.toFixed(2);
  }
}
