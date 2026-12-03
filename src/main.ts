import { Application } from 'pixi.js';
import { GameLoop } from './core/GameLoop.ts';
import { createInitialBuild, GamePhase } from './core/GameState.ts';
import { InputManager } from './core/InputManager.ts';
import { PRNG } from './core/PRNG.ts';
import { DamageTextPool } from './ecs/DamageTextPool.ts';
import { EnemyPool, MAX_ENEMIES } from './ecs/EnemyPool.ts';
import { PickupPool } from './ecs/PickupPool.ts';
import { ProjectilePool } from './ecs/ProjectilePool.ts';
import { createGrayboxAtlas } from './render/AtlasGenerator.ts';
import { BatchRenderer } from './render/BatchRenderer.ts';
import { DamageTextRenderer } from './render/DamageTextRenderer.ts';
import { SpatialHashGrid } from './spatial/SpatialHashGrid.ts';
import { updateCollisionSystem } from './systems/CollisionSystem.ts';
import { PlayerState, updateMovementSystem } from './systems/MovementSystem.ts';
import { updatePickupSystem } from './systems/PickupSystem.ts';
import { calcNextLevelXp, rollUpgradeChoices } from './systems/UpgradeSystem.ts';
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

  const atlas = createGrayboxAtlas();
  const renderer = new BatchRenderer(atlas);
  const textRenderer = new DamageTextRenderer();
  renderer.resize(app.screen.width, app.screen.height);

  app.stage.addChild(renderer.worldContainer);
  app.stage.addChild(textRenderer.container);

  const input = new InputManager(app.canvas);
  const prng = new PRNG(20261202);
  const enemies = new EnemyPool();
  const projectiles = new ProjectilePool();
  const pickups = new PickupPool();
  const damageTexts = new DamageTextPool();
  const grid = new SpatialHashGrid();
  const weaponSystem = new WeaponSystem();
  const hud = new HudOverlay();
  const levelUpModal = new LevelUpModal();

  const gameOverModal = document.getElementById('gameover-modal')!;
  const gameOverStats = document.getElementById('gameover-stats')!;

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
  let trickleTimer = 0;

  const spawnRing = (count: number): void => {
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
        z: 0,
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
    trickleTimer = 0;
    phase = 'PLAYING';

    gameOverModal.classList.remove('open');
    levelUpModal.hide();
    spawnRing(120);
  };

  spawnRing(120);

  document.getElementById('btn-spawn-500')?.addEventListener('click', () => spawnRing(500));
  document.getElementById('btn-spawn-3000')?.addEventListener('click', () => spawnRing(3000));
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

  const loop = new GameLoop(
    (dt) => {
      if (phase !== 'PLAYING') return;

      const t0 = performance.now();
      input.sample();
      if (input.consumeBurst()) {
        spawnRing(500);
      }

      // Temporary M3 trickle spawn until M4 WaveSpawner
      trickleTimer += dt;
      if (trickleTimer >= 1.5 && enemies.count < 250) {
        trickleTimer = 0;
        spawnRing(28);
      }

      updateMovementSystem(dt, player, input.moveX, input.moveY, enemies, grid);
      weaponSystem.update(dt, player, build, enemies, grid, projectiles, prng);
      updateCollisionSystem(
        dt,
        player,
        enemies,
        grid,
        projectiles,
        pickups,
        damageTexts,
        prng,
      );
      damageTexts.update(dt);

      const xpGained = updatePickupSystem(dt, player, build.pickupRadius, pickups);
      if (xpGained > 0) {
        build.xp += xpGained;
      }

      elapsed += dt;
      camX += (player.x - camX) * 0.14;
      camY += (player.y - camY) * 0.14;

      hud.updateFast(player, build, elapsed);

      // Check Level Up
      if (build.xp >= build.nextLevelXp) {
        build.xp -= build.nextLevelXp;
        build.level++;
        build.nextLevelXp = calcNextLevelXp(build.level);
        phase = 'LEVEL_UP';
        const choices = rollUpgradeChoices(build, prng);
        levelUpModal.show(choices, (picked) => {
          picked.apply(build, player);
          hud.updateFast(player, build, elapsed);
          phase = 'PLAYING';
        });
      } else if (player.hp <= 0) {
        phase = 'GAME_OVER';
        const min = String(Math.floor(elapsed / 60)).padStart(2, '0');
        const sec = String(Math.floor(elapsed % 60)).padStart(2, '0');
        gameOverStats.textContent = `存活時間 ${min}:${sec} ・ 等級 LV.${build.level} ・ 擊殺數 ${player.kills}`;
        gameOverModal.classList.add('open');
      }

      simAccumMs += performance.now() - t0;
    },
    (_alpha, frameDt) => {
      const t0 = performance.now();
      renderer.render(camX, camY, player, enemies, projectiles, pickups, elapsed);
      textRenderer.render(
        camX,
        camY,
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
