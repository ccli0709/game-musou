import { PlayerBuild } from '../core/GameState.ts';
import { PASSIVE_DEFS, PASSIVE_IDS } from '../data/passives.ts';
import { WEAPON_DEFS, WEAPON_IDS } from '../data/weapons.ts';
import { PlayerState } from '../systems/MovementSystem.ts';
import { BossHudInfo } from '../systems/WaveSpawner.ts';

export class HudOverlay {
  private readonly fpsEl = document.getElementById('stat-fps')!;
  private readonly enemiesEl = document.getElementById('stat-enemies')!;
  private readonly killsEl = document.getElementById('stat-kills')!;
  private readonly hpEl = document.getElementById('stat-hp')!;
  private readonly hpFillEl = document.getElementById('hp-bar-fill')!;
  private readonly musouFillEl = document.getElementById('musou-bar-fill')!;
  private readonly dashEl = document.getElementById('stat-dash')!;
  private readonly musouEl = document.getElementById('stat-musou')!;
  private readonly xpFillEl = document.getElementById('xp-bar-fill')!;
  private readonly levelEl = document.getElementById('stat-level')!;
  private readonly timerEl = document.getElementById('stat-timer')!;
  private readonly simEl = document.getElementById('stat-sim')!;
  private readonly renderEl = document.getElementById('stat-render')!;
  private readonly buildBarEl = document.getElementById('build-bar')!;
  private readonly bossWrapEl = document.getElementById('boss-bar-wrap')!;
  private readonly bossFillEl = document.getElementById('boss-bar-fill')!;

  updateFast(
    player: PlayerState,
    build: PlayerBuild,
    elapsedSec: number,
    bossInfo: BossHudInfo,
  ): void {
    const hpPct = Math.max(0, Math.min(100, (player.hp / player.maxHp) * 100));
    this.hpFillEl.style.width = `${hpPct.toFixed(1)}%`;
    this.hpEl.textContent = `${Math.ceil(player.hp)}/${player.maxHp}`;
    this.killsEl.textContent = String(player.kills);

    const mPct = Math.max(0, Math.min(100, (player.musou / player.maxMusou) * 100));
    this.musouFillEl.style.width = `${mPct.toFixed(1)}%`;
    this.musouEl.textContent =
      player.musou >= player.maxMusou
        ? 'READY!'
        : `${Math.floor(player.musou)}/${player.maxMusou}`;
    this.dashEl.textContent =
      player.dashCooldown <= 0 ? 'READY' : `${player.dashCooldown.toFixed(1)}s`;

    const xpPct = Math.max(0, Math.min(100, (build.xp / build.nextLevelXp) * 100));
    this.xpFillEl.style.width = `${xpPct.toFixed(1)}%`;
    this.levelEl.textContent = `LV. ${build.level}`;

    const totalSec = Math.floor(elapsedSec);
    const min = String(Math.floor(totalSec / 60)).padStart(2, '0');
    const sec = String(totalSec % 60).padStart(2, '0');
    this.timerEl.textContent = `${min}:${sec}`;

    if (bossInfo.active && bossInfo.maxHp > 0) {
      this.bossWrapEl.classList.add('open');
      const bPct = Math.max(0, Math.min(100, (bossInfo.hp / bossInfo.maxHp) * 100));
      this.bossFillEl.style.width = `${bPct.toFixed(1)}%`;
    } else {
      this.bossWrapEl.classList.remove('open');
    }
  }

  updateBuildSummary(build: PlayerBuild): void {
    const chips: string[] = [];
    for (const wId of WEAPON_IDS) {
      const lv = build.weapons[wId];
      if (lv <= 0) continue;
      const def = WEAPON_DEFS[wId];
      if (lv >= 6) {
        chips.push(`<span class="build-chip evo">★${def.evoName}</span>`);
      } else {
        chips.push(`<span class="build-chip">${def.shortName} ${lv}</span>`);
      }
    }
    for (const pId of PASSIVE_IDS) {
      const lv = build.passives[pId];
      if (lv <= 0) continue;
      const def = PASSIVE_DEFS[pId];
      chips.push(`<span class="build-chip passive">${def.shortName} ${lv}</span>`);
    }
    this.buildBarEl.innerHTML = chips.join('');
  }

  updatePerf(fps: number, enemyCount: number, simMs: number, renderMs: number): void {
    this.fpsEl.textContent = String(fps);
    this.enemiesEl.textContent = String(enemyCount);
    this.simEl.textContent = simMs.toFixed(2);
    this.renderEl.textContent = renderMs.toFixed(2);
  }
}
