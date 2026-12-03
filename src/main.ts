import { Application } from 'pixi.js';
import { SoundBank } from './audio/SoundBank.ts';
import { GameLoop } from './core/GameLoop.ts';
import { createInitialBuild, GamePhase } from './core/GameState.ts';
import { InputManager } from './core/InputManager.ts';
import { PRNG } from './core/PRNG.ts';
import { DamageTextPool } from './ecs/DamageTextPool.ts';
import { EnemyPool, MAX_ENEMIES } from './ecs/EnemyPool.ts';
import { PickupPool } from './ecs/PickupPool.ts';
import { ProjectilePool } from './ecs/ProjectilePool.ts';
import { loadGameAtlas } from './render/AtlasLoader.ts';
import { BatchRenderer } from './render/BatchRenderer.ts';
import { DamageTextRenderer } from './render/DamageTextRenderer.ts';
import { SpatialHashGrid } from './spatial/SpatialHashGrid.ts';
import { CombatFeedback, updateCollisionSystem } from './systems/CollisionSystem.ts';
import { PlayerState, updateMovementSystem } from './systems/MovementSystem.ts';
import { updatePickupSystem } from './systems/PickupSystem.ts';
import { calcNextLevelXp, rollUpgradeChoices } from './systems/UpgradeSystem.ts';
import { BossHudInfo, WaveSpawner } from './systems/WaveSpawner.ts';
import { WeaponSystem } from './systems/WeaponSystem.ts';
import { HudOverlay } from './ui/HudOverlay.ts';
import { LevelUpModal } from './ui/LevelUpModal.ts';

async function bootstrap(): Promise<void> {
  const host = document.getElementById('app');
  if (!host) throw new Error('#app element missing');

  const app = new Application();
  await app.init({
    resizeTo: window,
    backgroundColor: 0x111418,
    antialias: false,
    preference: 'webgl',
    powerPreference: 'high-performance',
  });
  host.appendChild(app.canvas);

  const atlas = await loadGameAtlas();
  const renderer = new BatchRenderer(atlas);
  const textRenderer = new DamageTextRenderer();
  renderer.resize(app.screen.width, app.screen.height);

  app.stage.addChild(renderer.worldContainer);
  app.stage.addChild(textRenderer.container);

  const sound = new SoundBank();
  const unlockAudio = (): void => sound.unlock();
  window.addEventListener('pointerdown', unlockAudio, { once: true });
  window.addEventListener('keydown', unlockAudio, { once: true });

  const input = new InputManager(app.canvas);
  const prng = new PRNG(20261202);
  const enemies = new EnemyPool();
  const projectiles = new ProjectilePool();
  const pickups = new PickupPool();
  const damageTexts = new DamageTextPool();
  const grid = new SpatialHashGrid();
  const weaponSystem = new WeaponSystem();
  const waveSpawner = new WaveSpawner();
  const hud = new HudOverlay();
  const levelUpModal = new LevelUpModal();

  const gameOverModal = document.getElementById('gameover-modal')!;
  const endTitleEl = document.getElementById('end-title')!;
  const gameOverStats = document.getElementById('gameover-stats')!;
  const muteBtn = document.getElementById('btn-mute')!;

  const player: PlayerState = {
    x: 0,
    y: 0,
    z: 0,
    vz: 0,
    speed: 240,
    radius: 14,
    facingLeft: false,
    hp: 100,
    maxHp: 100,
    invulnTimer: 0,
    kills: 0,
  };

  let build = createInitialBuild();
  let phase: GamePhase = 'PLAYING';
  let camX = 0;
  let camY = 0;
  let elapsed = 0;
  const bossInfo: BossHudInfo = { active: false, hp: 0, maxHp: 0 };
  const feedback: CombatFeedback = { shake: 0 };

  const toggleMute = (): void => {
    sound.unlock();
    const muted = sound.toggleMute();
    muteBtn.textContent = muted ? 'SFX: OFF' : 'SFX: ON';
  };
  muteBtn.addEventListener('click', toggleMute);
  window.addEventListener('keydown', (e) => {
    if (e.code === 'KeyM' && !e.repeat) toggleMute();
  });

  const spawnDebugRing = (count: number): void => {
    const minR = Math.max(app.screen.width, app.screen.height) * 0.55;
    const maxR = minR + 260;

    for (let i = 0; i < count; i++) {
      if (enemies.count >= MAX_ENEMIES) break;
      const angle = prng.next() * Math.PI * 2;
      const dist = prng.range(minR, maxR);
      const roll = prng.next();
      const typeId = roll < 0.7 ? 0 : roll < 0.9 ? 1 : 2;
      const speed = typeId === 1 ? 135 : typeId === 2 ? 75 : 100;
      const radius = typeId === 2 ? 15 : typeId === 1 ? 10 : 12;

      enemies.spawn({
        x: player.x + Math.cos(angle) * dist,
        y: player.y + Math.sin(angle) * dist,
        hp: typeId === 2 ? 90 : typeId === 1 ? 18 : 30,
        speed,
        radius,
        knockbackResist: typeId === 2 ? 0.55 : 0,
        typeId,
      });
    }
  };

  const resetGame = (): void => {
    enemies.clear();
    projectiles.clear();
    pickups.clear();
    damageTexts.clear();
    weaponSystem.reset();
    waveSpawner.reset();

    player.x = 0;
    player.y = 0;
    player.z = 0;
    player.vz = 0;
    player.speed = 240;
    player.hp = 100;
    player.maxHp = 100;
    player.invulnTimer = 0;
    player.kills = 0;

    build = createInitialBuild();
    camX = 0;
    camY = 0;
    elapsed = 0;
    bossInfo.active = false;
    feedback.shake = 0;
    phase = 'PLAYING';

    hud.updateBuildSummary(build);
    hud.updateFast(player, build, elapsed, bossInfo);
    gameOverModal.classList.remove('open');
    levelUpModal.hide();
  };

  hud.updateBuildSummary(build);

  document.getElementById('btn-spawn-500')?.addEventListener('click', () => spawnDebugRing(500));
  document.getElementById('btn-spawn-3000')?.addEventListener('click', () => spawnDebugRing(3000));
  document.getElementById('btn-skip-boss')?.addEventListener('click', () => {
    if (elapsed < 270) elapsed = 269.5;
  });
  document.getElementById('btn-clear')?.addEventListener('click', () => {
    enemies.clear();
    projectiles.clear();
    pickups.clear();
    damageTexts.clear();
  });
  document.getElementById('btn-restart')?.addEventListener('click', resetGame);

  window.addEventListener('resize', () => {
    renderer.resize(app.screen.width, app.screen.height);
  });

  let simAccumMs = 0;
  let renderAccumMs = 0;
  let frameCounter = 0;
  let fpsTimer = 0;

  const showEndModal = (victory: boolean): void => {
    phase = victory ? 'VICTORY' : 'GAME_OVER';
    endTitleEl.textContent = victory ? '討伐成功 VICTORY!' : '戰敗結算';
    endTitleEl.style.color = victory ? '#fde047' : '#f87171';
    const min = String(Math.floor(elapsed / 60)).padStart(2, '0');
    const sec = String(Math.floor(elapsed % 60)).padStart(2, '0');
    gameOverStats.textContent = `存活時間 ${min}:${sec} ・ 等級 LV.${build.level} ・ 擊殺數 ${player.kills}`;
    gameOverModal.classList.add('open');
  };

  const loop = new GameLoop(
    (dt) => {
      if (phase !== 'PLAYING') return;

      const t0 = performance.now();
      input.sample();
      if (input.consumeBurst()) {
        spawnDebugRing(500);
      }

      waveSpawner.update(
        dt,
        elapsed,
        app.screen.width,
        app.screen.height,
        player,
        enemies,
        projectiles,
        prng,
        bossInfo,
        sound,
        feedback,
      );

      updateMovementSystem(dt, player, input.moveX, input.moveY, enemies, grid);
      weaponSystem.update(
        dt,
        player,
        build,
        enemies,
        grid,
        projectiles,
        pickups,
        damageTexts,
        prng,
        sound,
      );
      const bossKilled = updateCollisionSystem(
        dt,
        player,
        enemies,
        grid,
        projectiles,
        pickups,
        damageTexts,
        prng,
        sound,
        feedback,
      );
      damageTexts.update(dt);

      const xpGained = updatePickupSystem(dt, player, build.pickupRadius, pickups);
      if (xpGained > 0) {
        build.xp += xpGained;
        sound.play('gem');
      }

      elapsed += dt;
      camX += (player.x - camX) * 0.14;
      camY += (player.y - camY) * 0.14;
      feedback.shake = feedback.shake > 0.2 ? feedback.shake * 0.85 : 0;

      hud.updateFast(player, build, elapsed, bossInfo);

      if (bossKilled) {
        showEndModal(true);
      } else if (player.hp <= 0) {
        showEndModal(false);
      } else if (build.xp >= build.nextLevelXp) {
        build.xp -= build.nextLevelXp;
        build.level++;
        build.nextLevelXp = calcNextLevelXp(build.level);
        phase = 'LEVEL_UP';
        sound.play('levelUp');
        const choices = rollUpgradeChoices(build, prng);
        levelUpModal.show(choices, (picked) => {
          picked.apply(build, player);
          hud.updateBuildSummary(build);
          hud.updateFast(player, build, elapsed, bossInfo);
          phase = 'PLAYING';
        });
      }

      simAccumMs += performance.now() - t0;
    },
    (_alpha, frameDt) => {
      const t0 = performance.now();
      const shakeX = feedback.shake > 0 ? (Math.random() - 0.5) * 2 * feedback.shake : 0;
      const shakeY = feedback.shake > 0 ? (Math.random() - 0.5) * 2 * feedback.shake : 0;
      const rCamX = camX + shakeX;
      const rCamY = camY + shakeY;

      renderer.render(rCamX, rCamY, player, enemies, projectiles, pickups, elapsed);
      textRenderer.render(
        rCamX,
        rCamY,
        app.screen.width,
        app.screen.height,
        damageTexts,
      );
      app.render();
      renderAccumMs += performance.now() - t0;

      frameCounter++;
      fpsTimer += frameDt;
      if (fpsTimer >= 0.5) {
        const fps = Math.round(frameCounter / fpsTimer);
        hud.updatePerf(
          fps,
          enemies.count,
          simAccumMs / frameCounter,
          renderAccumMs / frameCounter,
        );

        frameCounter = 0;
        fpsTimer = 0;
        simAccumMs = 0;
        renderAccumMs = 0;
      }
    },
  );

  app.ticker.stop();
  loop.start();
}

bootstrap().catch((err) => {
  console.error(err);
});
