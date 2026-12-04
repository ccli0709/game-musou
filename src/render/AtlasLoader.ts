import { Assets, Spritesheet, Texture } from 'pixi.js';
import { createGrayboxAtlas, GameAtlas } from './AtlasGenerator.ts';

/**
 * Loads an external PixiJS JSON spritesheet if available, falling back
 * per-frame to the procedural Graybox atlas so missing assets never crash.
 *
 * Expected external frame names in `assets/atlas.json`:
 * - ground_tile, shadow
 * - player_0, player_1
 * - enemy_normal_0, enemy_normal_1, enemy_flash
 * - enemy_fast_0, enemy_fast_1
 * - enemy_tank_0, enemy_tank_1
 * - enemy_boss_0, enemy_boss_1
 * - proj_knife, proj_bomb, proj_orbit, proj_boomerang
 * - vfx_explosion, vfx_slash, vfx_lightning
 * - gem_0, gem_1, gem_2, pickup_magnet, pickup_heal
 */
export async function loadGameAtlas(manifestUrl?: string): Promise<GameAtlas> {
  const fallback = createGrayboxAtlas();
  if (!manifestUrl) return fallback;

  try {
    const sheet = await Assets.load<Spritesheet>(manifestUrl);
    if (!sheet || !sheet.textures) return fallback;

    const tex = (name: string, fb: Texture): Texture => sheet.textures[name] ?? fb;

    return {
      baseTexture: fallback.baseTexture,
      groundTile: tex('ground_tile', fallback.groundTile),
      shadow: tex('shadow', fallback.shadow),
      player: [
        tex('player_0', fallback.player[0]),
        tex('player_1', fallback.player[1]),
      ],
      enemies: {
        normal: [
          tex('enemy_normal_0', fallback.enemies.normal[0]),
          tex('enemy_normal_1', fallback.enemies.normal[1]),
        ],
        flash: tex('enemy_flash', fallback.enemies.flash),
        fast: [
          tex('enemy_fast_0', fallback.enemies.fast[0]),
          tex('enemy_fast_1', fallback.enemies.fast[1]),
        ],
        tank: [
          tex('enemy_tank_0', fallback.enemies.tank[0]),
          tex('enemy_tank_1', fallback.enemies.tank[1]),
        ],
        boss: [
          tex('enemy_boss_0', fallback.enemies.boss[0]),
          tex('enemy_boss_1', fallback.enemies.boss[1]),
        ],
      },
      projectiles: {
        knife: tex('proj_knife', fallback.projectiles.knife),
        bomb: tex('proj_bomb', fallback.projectiles.bomb),
        orbit: tex('proj_orbit', fallback.projectiles.orbit),
        boomerang: tex('proj_boomerang', fallback.projectiles.boomerang),
        explosion: tex('vfx_explosion', fallback.projectiles.explosion),
        slash: tex('vfx_slash', fallback.projectiles.slash),
        lightning: tex('vfx_lightning', fallback.projectiles.lightning),
        enemyOrb: tex('proj_enemy_orb', fallback.projectiles.enemyOrb),
      },
      pickups: {
        gems: [
          tex('gem_0', fallback.pickups.gems[0]),
          tex('gem_1', fallback.pickups.gems[1]),
          tex('gem_2', fallback.pickups.gems[2]),
        ],
        magnet: tex('pickup_magnet', fallback.pickups.magnet),
        heal: tex('pickup_heal', fallback.pickups.heal),
      },
      vfx: {
        poison: tex('fx_poison', fallback.vfx.poison),
        blood: tex('fx_blood', fallback.vfx.blood),
        heal: tex('fx_heal', fallback.vfx.heal),
        wind: tex('fx_wind', fallback.vfx.wind),
        fire: tex('fx_fire', fallback.vfx.fire),
      },
    };
  } catch {
    return fallback;
  }
}
