import {
  Container,
  Graphics,
  Particle,
  ParticleContainer,
  Texture,
  TilingSprite,
} from 'pixi.js';
import { MapConfig } from '../data/types.ts';
import {
  BARREL_RESPAWN_SEC,
  BARREL_STATE_EXPLODING,
  BARREL_STATE_FUSE_LIT,
  BARREL_STATE_IDLE,
  BARREL_STATE_RESPAWN_WAIT,
  HazardSystem,
} from '../systems/HazardSystem.ts';
import { createFloorTextureCanvas } from './FloorGenerator.ts';
import {
  ENEMY_AI_CHARGER,
  ENEMY_AI_RANGED,
  ENEMY_FLAG_BOSS,
  ENEMY_FLAG_ELITE,
  ENEMY_FLAG_FACING_LEFT,
  EnemyPool,
  MAX_ENEMIES,
} from '../ecs/EnemyPool.ts';
import {
  MAX_PICKUPS,
  PICKUP_KIND_HEAL,
  PICKUP_KIND_MAGNET,
  PickupPool,
} from '../ecs/PickupPool.ts';
import {
  MAX_PROJECTILES,
  PROJ_KIND_BOMB,
  PROJ_KIND_BOOMERANG,
  PROJ_KIND_ENEMY_ORB,
  PROJ_KIND_EXPLOSION_VFX,
  PROJ_KIND_LIGHTNING_VFX,
  PROJ_KIND_ORBIT,
  PROJ_KIND_SLASH,
  ProjectilePool,
} from '../ecs/ProjectilePool.ts';
import {
  MAX_VFX_PARTICLES,
  VFX_BLOOD,
  VFX_FIRE,
  VFX_HEAL,
  VFX_POISON,
  VfxParticlePool,
} from '../ecs/VfxParticlePool.ts';
import { PERSPECTIVE_Y_SCALE, PlayerState } from '../systems/MovementSystem.ts';
import { GameAtlas } from './AtlasGenerator.ts';

const Y_BUCKETS = 256;
const CULL_PADDING = 96;
const MAX_VISIBLE_ENTITIES = MAX_ENEMIES + 1;

/**
 * Renders infinite ground tiling, ground shadows, Y-bucket-sorted 2.5D entities,
 * and projectiles using PixiJS v8 ParticleContainers for minimal draw calls.
 */
export class BatchRenderer {
  public readonly worldContainer = new Container();
  private readonly ground: TilingSprite;
  private readonly decorGraphics = new Graphics();
  private readonly dynamicDecorGraphics = new Graphics();
  private readonly shadowLayer: ParticleContainer;
  private readonly pickupLayer: ParticleContainer;
  private readonly entityLayer: ParticleContainer;
  private readonly projectileLayer: ParticleContainer;
  private readonly vfxLayer: ParticleContainer;
  private readonly playerOverlayGraphics = new Graphics();

  private readonly shadowPool: Particle[] = [];
  private readonly pickupPool: Particle[] = [];
  private readonly entityPool: Particle[] = [];
  private readonly projectilePool: Particle[] = [];
  private readonly vfxPool: Particle[] = [];

  // O(N) Y-Bucket Counting Sort buffers (zero per-frame allocation)
  private readonly bucketCounts = new Int32Array(Y_BUCKETS);
  private readonly bucketOffsets = new Int32Array(Y_BUCKETS);
  private readonly visibleIndices = new Int32Array(MAX_VISIBLE_ENTITIES);
  private readonly visibleBuckets = new Int32Array(MAX_VISIBLE_ENTITIES);
  private readonly sortedIndices = new Int32Array(MAX_VISIBLE_ENTITIES);

  private readonly enemyTextures: [Texture, Texture][];
  private dynamicFloorTexture: Texture | null = null;
  private viewW = 1280;
  private viewH = 720;

  constructor(private readonly atlas: GameAtlas) {
    this.enemyTextures = [
      atlas.enemies.normal,
      atlas.enemies.fast,
      atlas.enemies.tank,
      atlas.enemies.boss,
    ];

    this.ground = new TilingSprite({
      texture: atlas.groundTile,
      width: this.viewW,
      height: this.viewH,
    });

    this.shadowLayer = new ParticleContainer({
      dynamicProperties: {
        position: true,
        scale: true,
        rotation: false,
        color: true,
        uvs: false,
      },
    });

    this.pickupLayer = new ParticleContainer({
      dynamicProperties: {
        position: true,
        scale: true,
        rotation: false,
        color: true,
        uvs: true,
      },
    });

    this.entityLayer = new ParticleContainer({
      dynamicProperties: {
        position: true,
        scale: true,
        rotation: false,
        color: true,
        uvs: true,
      },
    });

    this.projectileLayer = new ParticleContainer({
      dynamicProperties: {
        position: true,
        scale: true,
        rotation: true,
        color: true,
        uvs: true,
      },
    });

    this.vfxLayer = new ParticleContainer({
      dynamicProperties: {
        position: true,
        scale: true,
        rotation: false,
        color: true,
        uvs: true,
      },
    });

    // Pre-allocate Particle pools
    for (let i = 0; i < MAX_VISIBLE_ENTITIES; i++) {
      const sp = new Particle({
        texture: atlas.shadow,
        anchorX: 0.5,
        anchorY: 0.5,
        scaleX: 0,
        scaleY: 0,
        alpha: 0,
      });
      this.shadowPool.push(sp);
      this.shadowLayer.addParticle(sp);

      const ep = new Particle({
        texture: atlas.enemies.normal[0],
        anchorX: 0.5,
        anchorY: 0.92,
        scaleX: 0,
        scaleY: 0,
        alpha: 0,
      });
      this.entityPool.push(ep);
      this.entityLayer.addParticle(ep);
    }

    for (let i = 0; i < MAX_PICKUPS; i++) {
      const kp = new Particle({
        texture: atlas.pickups.gems[0],
        anchorX: 0.5,
        anchorY: 0.5,
        scaleX: 0,
        scaleY: 0,
        alpha: 0,
      });
      this.pickupPool.push(kp);
      this.pickupLayer.addParticle(kp);
    }

    for (let i = 0; i < MAX_PROJECTILES; i++) {
      const pp = new Particle({
        texture: atlas.projectiles.knife,
        anchorX: 0.5,
        anchorY: 0.5,
        scaleX: 0,
        scaleY: 0,
        alpha: 0,
      });
      this.projectilePool.push(pp);
      this.projectileLayer.addParticle(pp);
    }

    for (let i = 0; i < MAX_VFX_PARTICLES; i++) {
      const vp = new Particle({
        texture: atlas.vfx.poison,
        anchorX: 0.5,
        anchorY: 0.5,
        scaleX: 0,
        scaleY: 0,
        alpha: 0,
      });
      this.vfxPool.push(vp);
      this.vfxLayer.addParticle(vp);
    }

    this.worldContainer.addChild(this.ground);
    this.worldContainer.addChild(this.decorGraphics);
    this.worldContainer.addChild(this.dynamicDecorGraphics);
    this.worldContainer.addChild(this.shadowLayer);
    this.worldContainer.addChild(this.pickupLayer);
    this.worldContainer.addChild(this.entityLayer);
    this.worldContainer.addChild(this.projectileLayer);
    this.worldContainer.addChild(this.vfxLayer);
    this.worldContainer.addChild(this.playerOverlayGraphics);
  }

  setMap(map: MapConfig): void {
    this.ground.tint = map.groundTint || '#ffffff';
    if (this.dynamicFloorTexture) {
      this.dynamicFloorTexture.destroy(true);
      this.dynamicFloorTexture = null;
    }
    const floorCanvas = createFloorTextureCanvas(
      map.floorStyle ?? 'grass',
      map.floorVariant ?? -1,
      map.floorSeed ?? 1024,
    );
    this.dynamicFloorTexture = Texture.from(floorCanvas);
    this.ground.texture = this.dynamicFloorTexture;

    const g = this.decorGraphics;
    g.clear();

    if (map.arenaBounds) {
      const hw = map.arenaBounds.halfW;
      const hh = map.arenaBounds.halfH * PERSPECTIVE_Y_SCALE;
      g.rect(-hw, -hh, hw * 2, hh * 2);
      g.stroke({ color: 0xef4444, width: 4, alpha: 0.65 });
    }

    for (const obs of map.obstacles) {
      const sy = obs.y * PERSPECTIVE_Y_SCALE;
      const kind = obs.kind ?? 'pillar';

      if (kind === 'barrel' || kind === 'lava') {
        // Rendered dynamically each frame in dynamicDecorGraphics
        continue;
      }

      if (kind === 'pit') {
        g.ellipse(obs.x, sy, obs.radius, obs.radius * PERSPECTIVE_Y_SCALE);
        g.fill({ color: 0x0f172a });
        g.stroke({ color: 0x38bdf8, width: 2.5, alpha: 0.7 });
        g.ellipse(obs.x, sy + 2, obs.radius * 0.72, obs.radius * PERSPECTIVE_Y_SCALE * 0.72);
        g.fill({ color: 0x0369a1, alpha: 0.55 });
      } else if (kind === 'poison_swamp') {
        g.ellipse(obs.x, sy, obs.radius, obs.radius * PERSPECTIVE_Y_SCALE);
        g.fill({ color: 0x365314, alpha: 0.78 });
        g.stroke({ color: 0x84cc16, width: 2, alpha: 0.85 });
        g.ellipse(obs.x - obs.radius * 0.25, sy - 4, 6, 4);
        g.fill({ color: 0xa3e635, alpha: 0.8 });
        g.ellipse(obs.x + obs.radius * 0.3, sy + 5, 4, 3);
        g.fill({ color: 0xa3e635, alpha: 0.7 });
      } else if (kind === 'spikes') {
        g.ellipse(obs.x, sy, obs.radius, obs.radius * PERSPECTIVE_Y_SCALE);
        g.fill({ color: 0x3f3f46, alpha: 0.8 });
        g.stroke({ color: 0xf87171, width: 2, alpha: 0.8 });
        // Draw sharp metallic spikes
        for (let s = -2; s <= 2; s++) {
          const sx = obs.x + s * (obs.radius * 0.32);
          g.moveTo(sx - 5, sy + 5);
          g.lineTo(sx, sy - 11);
          g.lineTo(sx + 5, sy + 5);
          g.closePath();
          g.fill({ color: 0xe2e8f0 });
        }
      } else if (kind === 'ice') {
        g.ellipse(obs.x, sy, obs.radius, obs.radius * PERSPECTIVE_Y_SCALE);
        g.fill({ color: 0x0ea5e9, alpha: 0.42 });
        g.stroke({ color: 0xbae6fd, width: 2.5, alpha: 0.9 });
        g.moveTo(obs.x - obs.radius * 0.45, sy - 6);
        g.lineTo(obs.x + obs.radius * 0.35, sy + 8);
        g.stroke({ color: 0xe0f2fe, width: 2, alpha: 0.7 });
      } else if (kind === 'heal_zone') {
        g.ellipse(obs.x, sy, obs.radius, obs.radius * PERSPECTIVE_Y_SCALE);
        g.fill({ color: 0x14532d, alpha: 0.45 });
        g.stroke({ color: 0x4ade80, width: 2.5, alpha: 0.9 });
        g.rect(obs.x - 10, sy - 3, 20, 6);
        g.rect(obs.x - 3, sy - 10, 6, 20);
        g.fill({ color: 0x86efac, alpha: 0.9 });
      } else if (kind === 'wind_boost') {
        g.ellipse(obs.x, sy, obs.radius, obs.radius * PERSPECTIVE_Y_SCALE);
        g.fill({ color: 0x0d9488, alpha: 0.35 });
        g.stroke({ color: 0x2dd4bf, width: 2, alpha: 0.85 });
        // Chevrons
        for (let c = -1; c <= 1; c++) {
          const cx = obs.x + c * 14;
          g.moveTo(cx - 5, sy - 6);
          g.lineTo(cx + 4, sy);
          g.lineTo(cx - 5, sy + 6);
          g.stroke({ color: 0x99f6e4, width: 2.5 });
        }
      } else {
        // High stone pillar (blocks movement AND projectiles)
        g.ellipse(obs.x, sy + 4, obs.radius * 1.05, obs.radius * 0.65);
        g.fill({ color: 0x000000, alpha: 0.45 });

        const pillarH = obs.radius * 1.1;
        g.roundRect(
          obs.x - obs.radius,
          sy - pillarH,
          obs.radius * 2,
          pillarH + obs.radius * 0.35,
          10,
        );
        g.fill({ color: 0x475569 });
        g.stroke({ color: 0x94a3b8, width: 2 });

        g.ellipse(obs.x, sy - pillarH + 4, obs.radius, obs.radius * 0.55);
        g.fill({ color: 0x64748b });
      }
    }
  }

  resize(w: number, h: number): void {
    this.viewW = w;
    this.viewH = h;
    this.ground.width = w;
    this.ground.height = h;
  }

  render(
    camX: number,
    camY: number,
    player: PlayerState,
    enemies: EnemyPool,
    projectiles: ProjectilePool,
    pickups: PickupPool,
    vfx: VfxParticlePool,
    elapsed: number,
    map?: MapConfig,
    hazard?: HazardSystem,
  ): void {
    const halfW = this.viewW * 0.5;
    const halfH = this.viewH * 0.5;

    // Scroll infinite ground tiling & static map decor
    this.ground.tilePosition.x = -camX + halfW;
    this.ground.tilePosition.y = -camY * PERSPECTIVE_Y_SCALE + halfH;
    this.decorGraphics.x = -camX + halfW;
    this.decorGraphics.y = -camY * PERSPECTIVE_Y_SCALE + halfH;
    this.dynamicDecorGraphics.x = this.decorGraphics.x;
    this.dynamicDecorGraphics.y = this.decorGraphics.y;

    this.renderDynamicHazards(elapsed, enemies, map, hazard);

    // 1. Frustum Cull & Bucket Assignment
    const minSx = -CULL_PADDING;
    const maxSx = this.viewW + CULL_PADDING;
    const minSy = -CULL_PADDING;
    const maxSy = this.viewH + CULL_PADDING;
    const totalH = maxSy - minSy;
    const bucketScale = (Y_BUCKETS - 1) / totalH;

    this.bucketCounts.fill(0);

    let visibleCount = 0;
    const eCount = enemies.count;
    const ex = enemies.x;
    const ey = enemies.y;

    for (let i = 0; i < eCount; i++) {
      const sx = ex[i] - camX + halfW;
      if (sx < minSx || sx > maxSx) continue;
      const sy = (ey[i] - camY) * PERSPECTIVE_Y_SCALE + halfH;
      if (sy < minSy || sy > maxSy) continue;

      let b = ((sy - minSy) * bucketScale) | 0;
      if (b < 0) b = 0;
      else if (b >= Y_BUCKETS) b = Y_BUCKETS - 1;

      this.visibleIndices[visibleCount] = i;
      this.visibleBuckets[visibleCount] = b;
      this.bucketCounts[b]++;
      visibleCount++;
    }

    // Add player as sentinel index -1
    {
      const psy = (player.y - camY) * PERSPECTIVE_Y_SCALE + halfH;
      let pb = ((psy - minSy) * bucketScale) | 0;
      if (pb < 0) pb = 0;
      else if (pb >= Y_BUCKETS) pb = Y_BUCKETS - 1;

      this.visibleIndices[visibleCount] = -1;
      this.visibleBuckets[visibleCount] = pb;
      this.bucketCounts[pb]++;
      visibleCount++;
    }

    // 2. Prefix sum for O(N) counting sort
    let offset = 0;
    for (let b = 0; b < Y_BUCKETS; b++) {
      this.bucketOffsets[b] = offset;
      offset += this.bucketCounts[b];
    }

    for (let k = 0; k < visibleCount; k++) {
      const b = this.visibleBuckets[k];
      const dst = this.bucketOffsets[b]++;
      this.sortedIndices[dst] = this.visibleIndices[k];
    }

    // 3. Write sorted entities + shadows into ParticlePools
    const ez = enemies.z;
    const eflags = enemies.flags;
    const etype = enemies.typeId;
    const eanim = enemies.animTime;
    const eflash = enemies.flashTimer;

    for (let k = 0; k < visibleCount; k++) {
      const idx = this.sortedIndices[k];
      const sp = this.shadowPool[k];
      const ep = this.entityPool[k];

      if (idx === -1) {
        // Player
        const sx = player.x - camX + halfW;
        const gsy = (player.y - camY) * PERSPECTIVE_Y_SCALE + halfH;
        const z = player.z;

        sp.x = sx;
        sp.y = gsy;
        const sScale = Math.max(0.35, 1.0 - z * 0.004);
        sp.scaleX = sScale;
        sp.scaleY = sScale;
        sp.alpha = Math.max(0.15, 0.55 - z * 0.003);

        ep.x = sx;
        ep.y = gsy - z;
        ep.scaleX = player.facingLeft ? -1 : 1;
        ep.scaleY = 1;
        const musouReady = player.musou >= player.maxMusou;
        if (musouReady) {
          ep.tint = ((elapsed * 10) | 0) % 2 === 0 ? 0xff7a7a : 0xffa6a6;
        } else {
          ep.tint = player.tint;
        }
        ep.alpha =
          player.invulnTimer > 0 ? (((elapsed * 24) | 0) & 1 ? 0.35 : 0.95) : 1;
        const frame = ((elapsed * 6) | 0) & 1;
        ep.texture = this.atlas.player[frame];
      } else {
        // Enemy
        const sx = ex[idx] - camX + halfW;
        const gsy = (ey[idx] - camY) * PERSPECTIVE_Y_SCALE + halfH;
        const z = ez[idx];
        const flags = eflags[idx];
        const isBoss = (flags & ENEMY_FLAG_BOSS) !== 0;
        const isElite = (flags & ENEMY_FLAG_ELITE) !== 0;
        const sizeMult = isBoss ? 2.1 : isElite ? 1.45 : 1.0;

        sp.x = sx;
        sp.y = gsy;
        const sScale = Math.max(0.35, 1.0 - z * 0.004) * sizeMult;
        sp.scaleX = sScale;
        sp.scaleY = sScale;
        sp.alpha = Math.max(0.15, 0.55 - z * 0.003);

        ep.x = sx;
        ep.y = gsy - z;
        const facingLeft = (flags & ENEMY_FLAG_FACING_LEFT) !== 0;
        ep.scaleX = (facingLeft ? -1 : 1) * sizeMult;
        ep.scaleY = sizeMult;
        ep.alpha = 1;
        const aiKind = enemies.aiKind[idx];
        const aiState = enemies.aiState[idx];
        if (eflash[idx] <= 0) {
          if (isElite) ep.tint = 0xfef08a;
          else if (aiKind === ENEMY_AI_CHARGER) ep.tint = aiState === 3 ? 0x94a3b8 : 0xfb923c;
          else if (aiKind === ENEMY_AI_RANGED) ep.tint = 0xc084fc;
          else ep.tint = 0xffffff;
        } else {
          ep.tint = 0xffffff;
        }

        if (eflash[idx] > 0) {
          ep.texture = this.atlas.enemies.flash;
        } else {
          const texPair = this.enemyTextures[etype[idx]] ?? this.enemyTextures[0];
          const frame = (eanim[idx] | 0) & 1;
          ep.texture = texPair[frame];
        }
      }
    }

    // Hide unused entity/shadow slots
    for (let k = visibleCount; k < MAX_VISIBLE_ENTITIES; k++) {
      const sp = this.shadowPool[k];
      if (sp.alpha === 0) break; // Earlier frames already zeroed the tail
      sp.alpha = 0;
      sp.scaleX = 0;
      sp.scaleY = 0;

      const ep = this.entityPool[k];
      ep.alpha = 0;
      ep.scaleX = 0;
      ep.scaleY = 0;
    }

    // 4. Render pickups (gems, magnets, heal drops)
    const kCount = pickups.count;
    let kOut = 0;
    for (let i = 0; i < kCount; i++) {
      const sx = pickups.x[i] - camX + halfW;
      if (sx < minSx || sx > maxSx) continue;
      const gsy = (pickups.y[i] - camY) * PERSPECTIVE_Y_SCALE + halfH;
      if (gsy < minSy || gsy > maxSy) continue;

      const kp = this.pickupPool[kOut++];
      kp.x = sx;
      kp.y = gsy - pickups.z[i];
      kp.alpha = 1;

      const kind = pickups.kind[i];
      if (kind === PICKUP_KIND_MAGNET) {
        kp.texture = this.atlas.pickups.magnet;
        kp.scaleX = 1.15;
        kp.scaleY = 1.15;
      } else if (kind === PICKUP_KIND_HEAL) {
        kp.texture = this.atlas.pickups.heal;
        kp.scaleX = 1.15;
        kp.scaleY = 1.15;
      } else {
        kp.texture = this.atlas.pickups.gems[pickups.tier[i]] ?? this.atlas.pickups.gems[0];
        kp.scaleX = 1;
        kp.scaleY = 1;
      }
    }

    for (let k = kOut; k < MAX_PICKUPS; k++) {
      const kp = this.pickupPool[k];
      if (kp.alpha === 0) break;
      kp.alpha = 0;
      kp.scaleX = 0;
      kp.scaleY = 0;
    }

    // 5. Render projectiles & transient combat VFX
    const pCount = projectiles.count;
    let pOut = 0;
    for (let i = 0; i < pCount; i++) {
      const sx = projectiles.x[i] - camX + halfW;
      if (sx < minSx || sx > maxSx) continue;
      const gsy = (projectiles.y[i] - camY) * PERSPECTIVE_Y_SCALE + halfH;
      if (gsy < minSy || gsy > maxSy) continue;

      const pp = this.projectilePool[pOut++];
      const kind = projectiles.kind[i];
      pp.x = sx;
      pp.y = gsy - projectiles.z[i];
      pp.rotation = projectiles.rotation[i];

      if (kind === PROJ_KIND_EXPLOSION_VFX) {
        const progress = 1 - projectiles.ttl[i] / projectiles.maxTtl[i];
        const targetDiameter = projectiles.radius[i] * 2;
        const baseSize = 64;
        const scale = (targetDiameter / baseSize) * (0.45 + progress * 0.65);
        pp.texture = this.atlas.projectiles.explosion;
        pp.scaleX = scale;
        pp.scaleY = scale * PERSPECTIVE_Y_SCALE;
        pp.alpha = Math.max(0, 1 - progress);
      } else if (kind === PROJ_KIND_LIGHTNING_VFX) {
        const progress = 1 - projectiles.ttl[i] / projectiles.maxTtl[i];
        pp.texture = this.atlas.projectiles.lightning;
        pp.y = gsy - 28;
        pp.scaleX = 1.4;
        pp.scaleY = 1.6;
        pp.alpha = Math.max(0, 1 - progress);
      } else if (kind === PROJ_KIND_SLASH) {
        const progress = 1 - projectiles.ttl[i] / projectiles.maxTtl[i];
        const scale = projectiles.radius[i] / 28;
        pp.texture = this.atlas.projectiles.slash;
        pp.scaleX = scale;
        pp.scaleY = scale * 0.85;
        pp.alpha = Math.max(0, 1 - progress);
      } else if (kind === PROJ_KIND_ORBIT) {
        const scale = projectiles.radius[i] / 14;
        pp.texture = this.atlas.projectiles.orbit;
        pp.scaleX = scale;
        pp.scaleY = scale;
        pp.alpha = 1;
      } else if (kind === PROJ_KIND_BOOMERANG) {
        const scale = projectiles.radius[i] / 14;
        pp.texture = this.atlas.projectiles.boomerang;
        pp.scaleX = scale;
        pp.scaleY = scale;
        pp.alpha = 1;
      } else if (kind === PROJ_KIND_BOMB) {
        pp.texture = this.atlas.projectiles.bomb;
        pp.scaleX = 1.1;
        pp.scaleY = 1.1;
        pp.alpha = 1;
      } else if (kind === PROJ_KIND_ENEMY_ORB) {
        pp.texture = this.atlas.projectiles.enemyOrb;
        pp.scaleX = 1.25;
        pp.scaleY = 1.25;
        pp.alpha = 1;
      } else {
        pp.texture = this.atlas.projectiles.knife;
        pp.scaleX = 1.15;
        pp.scaleY = 1.15;
        pp.alpha = 1;
      }
    }

    for (let k = pOut; k < MAX_PROJECTILES; k++) {
      const pp = this.projectilePool[k];
      if (pp.alpha === 0) break;
      pp.alpha = 0;
      pp.scaleX = 0;
      pp.scaleY = 0;
    }

    // 6. Render status VFX particles (poison bubbles, blood, heal crosses, wind, fire)
    const vCount = vfx.count;
    let vOut = 0;
    for (let i = 0; i < vCount; i++) {
      const sx = vfx.x[i] - camX + halfW;
      if (sx < minSx || sx > maxSx) continue;
      const gsy = (vfx.y[i] - camY) * PERSPECTIVE_Y_SCALE + halfH;
      if (gsy < minSy || gsy > maxSy) continue;

      const vp = this.vfxPool[vOut++];
      vp.x = sx;
      vp.y = gsy - vfx.z[i];
      const lifeRatio = Math.max(0, vfx.ttl[i] / vfx.maxTtl[i]);
      vp.alpha = Math.min(1, lifeRatio * 1.4);
      const s = vfx.scale[i];
      vp.scaleX = s;
      vp.scaleY = s;

      const k = vfx.kind[i];
      vp.texture =
        k === VFX_POISON
          ? this.atlas.vfx.poison
          : k === VFX_BLOOD
            ? this.atlas.vfx.blood
            : k === VFX_HEAL
              ? this.atlas.vfx.heal
              : k === VFX_FIRE
                ? this.atlas.vfx.fire
                : this.atlas.vfx.wind;
    }

    for (let k = vOut; k < MAX_VFX_PARTICLES; k++) {
      const vp = this.vfxPool[k];
      if (vp.alpha === 0) break;
      vp.alpha = 0;
      vp.scaleX = 0;
      vp.scaleY = 0;
    }

    this.shadowLayer.update();
    this.pickupLayer.update();
    this.entityLayer.update();
    this.projectileLayer.update();
    this.vfxLayer.update();
    this.renderPlayerStatusIcons(camX, camY, halfW, halfH, player, elapsed);
  }

  private renderPlayerStatusIcons(
    camX: number,
    camY: number,
    halfW: number,
    halfH: number,
    player: PlayerState,
    elapsed: number,
  ): void {
    const pg = this.playerOverlayGraphics;
    pg.clear();

    const psx = player.x - camX + halfW;
    const pby = (player.y - camY) * PERSPECTIVE_Y_SCALE + halfH - player.z;

    // 1. Musou Ready: Anger mark (💢) above head
    if (player.musou >= player.maxMusou) {
      const pulse = 1 + Math.sin(elapsed * 14) * 0.16;
      const ax = psx + 14;
      const ay = pby - 42;
      const r = 5.5 * pulse;
      const d = 2.2 * pulse;

      // 4 inward-curved corners forming 💢
      pg.moveTo(ax - r, ay - d);
      pg.lineTo(ax - d, ay - d);
      pg.lineTo(ax - d, ay - r);

      pg.moveTo(ax + r, ay - d);
      pg.lineTo(ax + d, ay - d);
      pg.lineTo(ax + d, ay - r);

      pg.moveTo(ax - r, ay + d);
      pg.lineTo(ax - d, ay + d);
      pg.lineTo(ax - d, ay + r);

      pg.moveTo(ax + r, ay + d);
      pg.lineTo(ax + d, ay + d);
      pg.lineTo(ax + d, ay + r);

      pg.stroke({ color: 0xef4444, width: 2.2 });
    }

    // 2. Post-dash recovery: Panting puff & sweat drop
    if (player.dashTimer <= 0 && player.dashCooldown > 0) {
      const dir = player.facingLeft ? -1 : 1;
      const phase = (elapsed * 4.5) % 1;
      const puffX = psx + dir * (13 + phase * 10);
      const puffY = pby - 20 - phase * 6;
      const alpha = Math.max(0.15, 1 - phase);

      // Breath puff lines & cloud
      pg.circle(puffX, puffY, 3.5 + phase * 2.5);
      pg.fill({ color: 0xe0f2fe, alpha: alpha * 0.75 });
      pg.stroke({ color: 0x7dd3fc, width: 1.2, alpha });

      // Sweat drop on opposite side of head
      const dropX = psx - dir * 13;
      const dropY = pby - 34 + phase * 7;
      pg.ellipse(dropX, dropY, 2.2, 3.5);
      pg.fill({ color: 0x38bdf8, alpha: alpha * 0.9 });
    }
  }

  private renderDynamicHazards(
    elapsed: number,
    enemies: EnemyPool,
    map?: MapConfig,
    hazard?: HazardSystem,
  ): void {
    const dg = this.dynamicDecorGraphics;
    dg.clear();

    // Charger telegraph red lines & stun indicators
    for (let i = 0; i < enemies.count; i++) {
      if (enemies.aiKind[i] !== ENEMY_AI_CHARGER) continue;
      const state = enemies.aiState[i];
      if (state === 1) {
        const sx = enemies.x[i];
        const sy = enemies.y[i] * PERSPECTIVE_Y_SCALE;
        const ex = sx + enemies.chargeDx[i] * 240;
        const ey = sy + enemies.chargeDy[i] * 240 * PERSPECTIVE_Y_SCALE;
        dg.moveTo(sx, sy);
        dg.lineTo(ex, ey);
        dg.stroke({ color: 0xef4444, width: 4, alpha: 0.75 });
      }
    }

    if (!map || map.obstacles.length === 0) return;

    const erupting = HazardSystem.isLavaErupting(elapsed);
    const charge = HazardSystem.getLavaChargeRatio(elapsed);

    for (let i = 0; i < map.obstacles.length; i++) {
      const obs = map.obstacles[i];
      const kind = obs.kind ?? 'pillar';
      const sy = obs.y * PERSPECTIVE_Y_SCALE;

      if (kind === 'barrel') {
        const st = hazard ? hazard.barrelState[i] : BARREL_STATE_IDLE;
        if (st === BARREL_STATE_RESPAWN_WAIT) {
          const remain = hazard ? hazard.barrelTimer[i] : 0;
          const progress = Math.max(0, Math.min(1, 1 - remain / BARREL_RESPAWN_SEC));
          dg.ellipse(obs.x, sy, obs.radius, obs.radius * PERSPECTIVE_Y_SCALE);
          dg.stroke({ color: 0x94a3b8, width: 1.5, alpha: 0.45 });
          dg.ellipse(
            obs.x,
            sy,
            obs.radius * progress,
            obs.radius * PERSPECTIVE_Y_SCALE * progress,
          );
          dg.fill({ color: 0xef4444, alpha: 0.25 });
          continue;
        }

        if (st === BARREL_STATE_EXPLODING) {
          const pulse = 0.85 + Math.sin(elapsed * 32) * 0.2;
          const r = 165 * pulse;
          dg.ellipse(obs.x, sy, r, r * PERSPECTIVE_Y_SCALE);
          dg.fill({ color: 0xf97316, alpha: 0.28 });
          dg.stroke({ color: 0xfef08a, width: 2.5, alpha: 0.75 });
          continue;
        }

        const isLit = st === BARREL_STATE_FUSE_LIT;
        const flashWhite = isLit && ((elapsed * 18) | 0) % 2 === 0;
        const wobble = isLit ? 1 + Math.sin(elapsed * 26) * 0.08 : 1;

        if (isLit) {
          // Danger radius telegraph ring
          dg.ellipse(obs.x, sy, 165, 165 * PERSPECTIVE_Y_SCALE);
          dg.stroke({ color: 0xef4444, width: 2, alpha: 0.55 });
        }

        dg.ellipse(obs.x, sy + 4, obs.radius * wobble, obs.radius * 0.6 * wobble);
        dg.fill({ color: 0x000000, alpha: 0.45 });
        dg.roundRect(
          obs.x - obs.radius * 0.85 * wobble,
          sy - 26 * wobble,
          obs.radius * 1.7 * wobble,
          32 * wobble,
          6,
        );
        dg.fill({ color: flashWhite ? 0xfef08a : 0xdc2626 });
        dg.stroke({ color: 0xfef08a, width: 2 });
        dg.ellipse(obs.x, sy - 26 * wobble, obs.radius * 0.85 * wobble, obs.radius * 0.45 * wobble);
        dg.fill({ color: flashWhite ? 0xffffff : 0xef4444 });

        if (isLit) {
          // Animated burning fuse & spark on top
          const sparkX = obs.x + Math.sin(elapsed * 28) * 4;
          const sparkY = sy - 34 - Math.abs(Math.cos(elapsed * 22)) * 5;
          dg.moveTo(obs.x, sy - 26);
          dg.lineTo(sparkX, sparkY);
          dg.stroke({ color: 0xfde047, width: 2 });
          dg.circle(sparkX, sparkY, 4.5);
          dg.fill({ color: 0xfef08a });
        }
      } else if (kind === 'lava') {
        const bubble = 0.55 + Math.sin(elapsed * 5 + i * 1.7) * 0.12;
        dg.ellipse(obs.x, sy, obs.radius, obs.radius * PERSPECTIVE_Y_SCALE);
        if (erupting) {
          dg.fill({ color: 0xf97316, alpha: 0.88 });
          dg.stroke({ color: 0xfef08a, width: 3 });
          dg.ellipse(obs.x, sy, obs.radius * bubble, obs.radius * PERSPECTIVE_Y_SCALE * bubble);
          dg.fill({ color: 0xfef08a, alpha: 0.65 });
        } else {
          dg.fill({ color: 0x451a03, alpha: 0.68 });
          dg.stroke({ color: 0xea580c, width: 2, alpha: 0.35 + charge * 0.65 });
          // Ambient bubbling magma core
          dg.ellipse(
            obs.x,
            sy,
            obs.radius * Math.max(charge, bubble * 0.6),
            obs.radius * PERSPECTIVE_Y_SCALE * Math.max(charge, bubble * 0.6),
          );
          dg.fill({ color: 0xdc2626, alpha: 0.4 });
        }
      }
    }
  }
}
