import { Application } from 'pixi.js';
import { SoundBank } from './audio/SoundBank.ts';
import { GameLoop } from './core/GameLoop.ts';
import { createInitialBuild, DMG_SRC_MUSOU, GamePhase } from './core/GameState.ts';
import { InputManager } from './core/InputManager.ts';
import {
  DIFFICULTY_MAP,
  DifficultyTier,
  loadMetaSave,
  recordEndlessScore,
  saveMetaSave,
} from './core/MetaSave.ts';
import { PRNG } from './core/PRNG.ts';
import { loadGameContent } from './data/ContentLoader.ts';
import { CharacterConfig, MapConfig, StageConfig } from './data/types.ts';
import { DamageTextPool } from './ecs/DamageTextPool.ts';
import { EnemyPool, MAX_ENEMIES } from './ecs/EnemyPool.ts';
import { PickupPool } from './ecs/PickupPool.ts';
import { PROJ_KIND_SLASH, ProjectilePool } from './ecs/ProjectilePool.ts';
import { VfxParticlePool } from './ecs/VfxParticlePool.ts';
import { loadGameAtlas } from './render/AtlasLoader.ts';
import { BatchRenderer } from './render/BatchRenderer.ts';
import { DamageTextRenderer } from './render/DamageTextRenderer.ts';
import { SpatialHashGrid } from './spatial/SpatialHashGrid.ts';
import {
  CombatFeedback,
  triggerMusouBurst,
  updateCollisionSystem,
} from './systems/CollisionSystem.ts';
import { EventRunner } from './systems/EventRunner.ts';
import { HazardSystem } from './systems/HazardSystem.ts';
import { PlayerState, updateMovementSystem } from './systems/MovementSystem.ts';
import { updatePickupSystem } from './systems/PickupSystem.ts';
import {
  calcNextLevelXp,
  pickAutoUpgrade,
  rollUpgradeChoices,
} from './systems/UpgradeSystem.ts';
import { BossHudInfo, WaveSpawner } from './systems/WaveSpawner.ts';
import { WeaponSystem } from './systems/WeaponSystem.ts';
import { HudOverlay } from './ui/HudOverlay.ts';
import { LevelUpModal } from './ui/LevelUpModal.ts';
import { LobbyModal } from './ui/LobbyModal.ts';
import { PauseModal, renderDpsBarsHtml } from './ui/PauseModal.ts';
import { StoryOverlay } from './ui/StoryOverlay.ts';

async function bootstrap(): Promise<void> {
  const host = document.getElementById('app');
  if (!host) throw new Error('#app element missing');

  const [content, atlas] = await Promise.all([loadGameContent(), loadGameAtlas()]);
  const metaSave = loadMetaSave();

  const app = new Application();
  await app.init({
    resizeTo: window,
    backgroundColor: 0x111418,
    antialias: false,
    preference: 'webgl',
    powerPreference: 'high-performance',
  });
  host.appendChild(app.canvas);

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
  const vfxParticles = new VfxParticlePool();
  const grid = new SpatialHashGrid();
  const weaponSystem = new WeaponSystem();
  const waveSpawner = new WaveSpawner();
  const eventRunner = new EventRunner();
  const hazardSystem = new HazardSystem();
  const hud = new HudOverlay();
  const levelUpModal = new LevelUpModal();
  const lobbyModal = new LobbyModal();
  const storyOverlay = new StoryOverlay();

  const gameOverModal = document.getElementById('gameover-modal')!;
  const endTitleEl = document.getElementById('end-title')!;
  const gameOverStats = document.getElementById('gameover-stats')!;
  const dpsBreakdownEl = document.getElementById('dps-breakdown')!;
  const endlessBtn = document.getElementById('btn-enter-endless')!;
  const endlessBadgeEl = document.getElementById('stat-endless')!;
  const muteBtn = document.getElementById('btn-mute')!;
  const eventToast = document.getElementById('event-toast')!;

  let toastTimer = 0;
  const showToast = (msg: string): void => {
    eventToast.textContent = msg;
    eventToast.classList.add('open');
    toastTimer = 2.6;
  };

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
    dashTimer: 0,
    dashCooldown: 0,
    dashDx: 1,
    dashDy: 0,
    musou: 0,
    maxMusou: 100,
    slowMoTimer: 0,
    tint: 0xffffff,
  };

  let activeStage: StageConfig = content.stages[0];
  let activeMap: MapConfig = content.mapById[activeStage.mapId] ?? content.maps[0];
  let activeChar: CharacterConfig =
    content.characterById[metaSave.selectedCharacterId] ?? content.characters[0];
  let activeDiff: DifficultyTier = 'NORMAL';
  let build = createInitialBuild(metaSave, activeChar);
  let phase: GamePhase = 'LOBBY';
  let camX = 0;
  let camY = 0;
  let elapsed = 0;
  let isEndless = false;
  let endlessStartElapsed = 0;
  const bossInfo: BossHudInfo = { active: false, hp: 0, maxHp: 0 };
  const feedback: CombatFeedback = { shake: 0 };

  const toggleMute = (): void => {
    sound.unlock();
    const muted = sound.toggleMute();
    muteBtn.textContent = muted ? 'SFX: OFF' : 'SFX: ON';
  };
  muteBtn.addEventListener('click', toggleMute);
  const togglePause = (): void => {
    if (phase === 'PLAYING') {
      phase = 'PAUSED';
      pauseModal.show(
        player,
        build,
        activeChar,
        activeStage,
        activeMap,
        DIFFICULTY_MAP[activeDiff],
        content,
        elapsed,
      );
    } else if (phase === 'PAUSED') {
      pauseModal.hide();
      phase = 'PLAYING';
    }
  };
  const pauseModal = new PauseModal(togglePause);

  const toggleUpgradeSettings = (): void => {
    if (phase === 'PLAYING') {
      phase = 'LEVEL_UP';
      levelUpModal.showSettings(
        build.autoUpgradeMode,
        (mode) => {
          build.autoUpgradeMode = mode;
        },
        () => {
          phase = 'PLAYING';
        },
      );
    } else if (phase === 'LEVEL_UP' && levelUpModal.isOpen()) {
      levelUpModal.hide();
      phase = 'PLAYING';
    }
  };

  document.getElementById('btn-pause')?.addEventListener('click', togglePause);
  document.getElementById('btn-upgrade-cfg')?.addEventListener('click', toggleUpgradeSettings);
  window.addEventListener('keydown', (e) => {
    if (e.code === 'KeyM' && !e.repeat) toggleMute();
    else if (e.code === 'KeyQ' && !e.repeat) togglePause();
    else if (e.code === 'KeyC' && !e.repeat) toggleUpgradeSettings();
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

  const playStoryHook = (storyId: string | undefined, after: () => void): void => {
    if (!storyId) {
      after();
      return;
    }
    const story = content.storyById[storyId];
    if (!story) {
      after();
      return;
    }
    phase = 'STORY';
    storyOverlay.play(story, after);
  };

  const startStage = (
    stage: StageConfig,
    diff: DifficultyTier,
    char?: CharacterConfig,
  ): void => {
    activeStage = stage;
    activeDiff = diff;
    activeChar =
      char ??
      content.characterById[metaSave.selectedCharacterId] ??
      content.characters[0];
    activeMap = content.mapById[stage.mapId] ?? content.maps[0];

    app.renderer.background.color = activeMap.ambientColor || '#111418';
    renderer.setMap(activeMap);
    hazardSystem.loadMap(activeMap);

    enemies.clear();
    projectiles.clear();
    pickups.clear();
    damageTexts.clear();
    vfxParticles.clear();
    weaponSystem.reset();
    waveSpawner.reset();
    eventRunner.loadStage(stage, content);

    build = createInitialBuild(metaSave, activeChar);
    const maxHp = 100 + metaSave.talents.vitality * 20;

    player.x = 0;
    player.y = 0;
    player.z = 0;
    player.vz = 0;
    player.speed = 240 * build.moveSpeedMult;
    player.hp = maxHp;
    player.maxHp = maxHp;
    player.invulnTimer = 0;
    player.kills = 0;
    player.dashTimer = 0;
    player.dashCooldown = 0;
    player.musou = 0;
    player.slowMoTimer = 0;
    player.tint = Number.parseInt((activeChar?.tint ?? '#ffffff').replace('#', ''), 16) || 0xffffff;

    camX = 0;
    camY = 0;
    elapsed = 0;
    isEndless = false;
    endlessStartElapsed = 0;
    endlessBadgeEl.style.display = 'none';
    bossInfo.active = false;
    feedback.shake = 0;
    toastTimer = 0;
    eventToast.classList.remove('open');

    hud.updateBuildSummary(build);
    hud.updateFast(player, build, elapsed, bossInfo);
    gameOverModal.classList.remove('open');
    levelUpModal.hide();
    pauseModal.hide();

    playStoryHook(stage.storyHooks?.onStart, () => {
      phase = 'PLAYING';
    });
  };

  const openLobby = (): void => {
    phase = 'LOBBY';
    gameOverModal.classList.remove('open');
    levelUpModal.hide();
    pauseModal.hide();
    storyOverlay.hide();
    lobbyModal.show(content, metaSave, startStage);
  };

  const params = new URLSearchParams(window.location.search);
  const qStage = params.get('stage');
  const qDiff = params.get('diff') as DifficultyTier | null;
  if (qStage && content.stageById[qStage]) {
    const diff = qDiff && DIFFICULTY_MAP[qDiff] ? qDiff : 'NORMAL';
    startStage(content.stageById[qStage], diff);
  } else {
    openLobby();
  }

  document.getElementById('btn-spawn-500')?.addEventListener('click', () => spawnDebugRing(500));
  document.getElementById('btn-spawn-3000')?.addEventListener('click', () => spawnDebugRing(3000));
  document.getElementById('btn-skip-boss')?.addEventListener('click', () => {
    if (elapsed < activeStage.bossSpawnSec) elapsed = activeStage.bossSpawnSec - 0.5;
  });
  document.getElementById('btn-clear')?.addEventListener('click', () => {
    enemies.clear();
    projectiles.clear();
    pickups.clear();
    damageTexts.clear();
    vfxParticles.clear();
  });
  document
    .getElementById('btn-restart')
    ?.addEventListener('click', () => startStage(activeStage, activeDiff));
  document.getElementById('btn-back-lobby')?.addEventListener('click', openLobby);
  endlessBtn.addEventListener('click', () => {
    isEndless = true;
    endlessStartElapsed = elapsed;
    waveSpawner.enterEndless(elapsed);
    player.hp = Math.min(player.maxHp, player.hp + Math.round(player.maxHp * 0.5));
    player.invulnTimer = 1.5;
    gameOverModal.classList.remove('open');
    endlessBadgeEl.style.display = 'block';
    endlessBadgeEl.textContent = '無盡深淵 x1.00';
    phase = 'PLAYING';
    showToast('🔥 已踏入無盡深淵！每分鐘敵軍強度指數上升！');
  });

  window.addEventListener('resize', () => {
    renderer.resize(app.screen.width, app.screen.height);
  });

  let simAccumMs = 0;
  let renderAccumMs = 0;
  let frameCounter = 0;
  let fpsTimer = 0;

  const showEndModal = (victory: boolean): void => {
    phase = victory ? 'VICTORY' : 'GAME_OVER';
    const diffCfg = DIFFICULTY_MAP[activeDiff];
    const greedMult = 1 + metaSave.talents.greed * 0.15;
    const progressRatio = victory ? 1 : Math.min(0.6, elapsed / activeStage.bossSpawnSec);
    const earnedSouls = Math.max(
      5,
      Math.round(activeStage.baseSoulReward * diffCfg.rewardMult * progressRatio * greedMult),
    );

    metaSave.souls += earnedSouls;
    if (victory) {
      if (activeStage.order >= metaSave.unlockedOrder) {
        metaSave.unlockedOrder = activeStage.order + 1;
      }
      const list = metaSave.clearedDiffs[activeStage.id] ?? [];
      if (!list.includes(activeDiff)) {
        list.push(activeDiff);
        metaSave.clearedDiffs[activeStage.id] = list;
      }
    } else if (isEndless) {
      recordEndlessScore(metaSave, {
        kills: player.kills,
        timeSec: Math.floor(elapsed),
        stageName: activeStage.name,
        charName: activeChar.name,
      });
    }
    saveMetaSave(metaSave);

    endlessBtn.style.display = victory && !isEndless ? 'inline-block' : 'none';
    endTitleEl.textContent = victory
      ? '討伐成功 VICTORY!'
      : isEndless
        ? '無盡深淵止步'
        : '戰敗結算';
    endTitleEl.style.color = victory ? '#fde047' : isEndless ? '#fb923c' : '#f87171';
    const min = String(Math.floor(elapsed / 60)).padStart(2, '0');
    const sec = String(Math.floor(elapsed % 60)).padStart(2, '0');
    gameOverStats.textContent = `${activeStage.name} (${diffCfg.label}${isEndless ? '・無盡' : ''}) ・ 存活 ${min}:${sec} ・ 擊殺 ${player.kills} ・ 獲得 ${earnedSouls} 魂晶`;
    dpsBreakdownEl.innerHTML = renderDpsBarsHtml(build, elapsed);
    gameOverModal.classList.add('open');
  };

  const loop = new GameLoop(
    (dt) => {
      if (toastTimer > 0) {
        toastTimer -= dt;
        if (toastTimer <= 0) eventToast.classList.remove('open');
      }

      if (phase !== 'PLAYING') return;

      const t0 = performance.now();
      input.sample();

      // Dash (Space / Shift)
      if (input.consumeDash() && player.dashCooldown <= 0 && player.dashTimer <= 0) {
        player.dashTimer = 0.22;
        player.dashCooldown = 1.4;
        player.invulnTimer = Math.max(player.invulnTimer, 0.25);
        if (input.moveX !== 0 || input.moveY !== 0) {
          player.dashDx = input.moveX;
          player.dashDy = input.moveY;
        } else {
          player.dashDx = player.facingLeft ? -1 : 1;
          player.dashDy = 0;
        }
        sound.play('lightning');

        // Kensei dash slash wave
        if (build.dashSlash) {
          const angle = Math.atan2(player.dashDy, player.dashDx);
          projectiles.spawn({
            kind: PROJ_KIND_SLASH,
            x: player.x + player.dashDx * 64,
            y: player.y + player.dashDy * 64,
            z: 16,
            vx: player.dashDx * 220,
            vy: player.dashDy * 220,
            vz: 0,
            damage: 45 * build.damageMult,
            radius: 75 * build.areaMult,
            ttl: 0.22,
            pierce: -1,
            rotation: angle,
            hitCooldown: 0.25,
            sourceId: DMG_SRC_MUSOU,
          });
        }
      }

      // Musou Burst (E)
      let musouBossKilled = false;
      if (input.consumeMusou() && player.musou >= player.maxMusou) {
        musouBossKilled = triggerMusouBurst(
          player,
          build,
          enemies,
          grid,
          projectiles,
          pickups,
          damageTexts,
          prng,
          sound,
          feedback,
          vfxParticles,
        );
        showToast('⚡ 無雙亂舞！！');
      }

      // Apply slow-motion time scale during Musou Burst
      let simDt = dt;
      if (player.slowMoTimer > 0) {
        player.slowMoTimer = Math.max(0, player.slowMoTimer - dt);
        simDt = dt * 0.28;
      }

      const bossSpawnedNow = waveSpawner.update(
        simDt,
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
        activeStage,
        DIFFICULTY_MAP[activeDiff],
        content,
        isEndless,
        endlessStartElapsed,
      );

      const firedEvent = eventRunner.update(
        elapsed,
        app.screen.width,
        app.screen.height,
        player,
        enemies,
        pickups,
        prng,
        activeStage,
        DIFFICULTY_MAP[activeDiff],
      );
      if (firedEvent) {
        showToast(`⚠ 戰場事件：${firedEvent}`);
      }

      const hazardBossKilled = hazardSystem.update(
        simDt,
        elapsed,
        activeMap,
        player,
        enemies,
        grid,
        projectiles,
        pickups,
        damageTexts,
        prng,
        sound,
        feedback,
        vfxParticles,
        build.damageStats,
      );

      updateMovementSystem(simDt, player, input.moveX, input.moveY, enemies, grid, {
        map: activeMap,
        hazard: hazardSystem,
        projectiles,
        enemies,
        pickups,
        texts: damageTexts,
        prng,
        sound,
        feedback,
        vfx: vfxParticles,
        grid,
      });
      weaponSystem.update(
        simDt,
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
      const bossKilled =
        updateCollisionSystem(
          simDt,
          player,
          enemies,
          grid,
          projectiles,
          pickups,
          damageTexts,
          prng,
          sound,
          feedback,
          activeMap,
          hazardSystem,
          vfxParticles,
          build.barrelDamageMult,
          build.damageStats,
        ) ||
        hazardBossKilled ||
        musouBossKilled;
      damageTexts.update(simDt);
      vfxParticles.update(simDt);

      const xpGained = updatePickupSystem(simDt, player, build.pickupRadius, pickups);
      if (xpGained > 0) {
        build.xp += Math.round(xpGained * build.xpMult);
        sound.play('gem');
      }

      elapsed += simDt;
      camX += (player.x - camX) * 0.14;
      camY += (player.y - camY) * 0.14;
      feedback.shake = feedback.shake > 0.2 ? feedback.shake * 0.85 : 0;

      hud.updateFast(player, build, elapsed, bossInfo);
      if (isEndless) {
        const endlessMin = Math.max(0, (elapsed - endlessStartElapsed) / 60);
        endlessBadgeEl.textContent = `無盡深淵 x${Math.pow(1.45, endlessMin).toFixed(2)}`;
      }

      if (bossKilled && !isEndless) {
        playStoryHook(activeStage.storyHooks?.onVictory, () => {
          showEndModal(true);
        });
      } else if (bossKilled && isEndless) {
        player.hp = Math.min(player.maxHp, player.hp + 35);
        showToast('⚡ 擊敗深淵 Boss！回復 35 HP');
      } else if (player.hp <= 0) {
        showEndModal(false);
      } else if (bossSpawnedNow) {
        playStoryHook(activeStage.storyHooks?.onBossSpawn, () => {
          phase = 'PLAYING';
        });
      } else if (build.xp >= build.nextLevelXp) {
        build.xp -= build.nextLevelXp;
        build.level++;
        build.nextLevelXp = calcNextLevelXp(build.level);
        sound.play('levelUp');
        const choices = rollUpgradeChoices(build, prng);

        if (build.autoUpgradeMode !== 'manual') {
          const picked = pickAutoUpgrade(choices, build.autoUpgradeMode, prng);
          picked.apply(build, player);
          hud.updateBuildSummary(build);
          hud.updateFast(player, build, elapsed, bossInfo);
          showToast(`✨ 自動升級：${picked.title} (${picked.levelLabel})`);
        } else {
          phase = 'LEVEL_UP';
          levelUpModal.show(
            choices,
            build.autoUpgradeMode,
            (picked) => {
              picked.apply(build, player);
              hud.updateBuildSummary(build);
              hud.updateFast(player, build, elapsed, bossInfo);
              phase = 'PLAYING';
            },
            (newMode) => {
              build.autoUpgradeMode = newMode;
            },
          );
        }
      }

      simAccumMs += performance.now() - t0;
    },
    (_alpha, frameDt) => {
      const t0 = performance.now();
      const shakeX = feedback.shake > 0 ? (Math.random() - 0.5) * 2 * feedback.shake : 0;
      const shakeY = feedback.shake > 0 ? (Math.random() - 0.5) * 2 * feedback.shake : 0;
      const rCamX = camX + shakeX;
      const rCamY = camY + shakeY;

      renderer.render(
        rCamX,
        rCamY,
        player,
        enemies,
        projectiles,
        pickups,
        vfxParticles,
        elapsed,
        activeMap,
        hazardSystem,
      );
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
