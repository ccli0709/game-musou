import { Rectangle, Texture } from 'pixi.js';

export interface GameAtlas {
  baseTexture: Texture;
  groundTile: Texture;
  shadow: Texture;
  player: [Texture, Texture];
  enemies: {
    normal: [Texture, Texture];
    flash: Texture;
    fast: [Texture, Texture];
    tank: [Texture, Texture];
  };
  projectiles: {
    knife: Texture;
    bomb: Texture;
    explosion: Texture;
  };
  pickups: {
    gems: [Texture, Texture, Texture];
    magnet: Texture;
    heal: Texture;
  };
}

/**
 * Generates a single packed Canvas2D sprite atlas at startup.
 * All textures share one GPU source so ParticleContainers render in minimal Draw Calls.
 */
export function createGrayboxAtlas(): GameAtlas {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas2D context unavailable');

  // 1. Ground tile (128x128 at 0,0)
  ctx.fillStyle = '#1b2420';
  ctx.fillRect(0, 0, 128, 128);
  ctx.strokeStyle = '#23302a';
  ctx.lineWidth = 1;
  ctx.strokeRect(0.5, 0.5, 127, 127);
  ctx.fillStyle = '#26352e';
  ctx.fillRect(24, 30, 4, 4);
  ctx.fillRect(88, 72, 4, 4);
  ctx.fillRect(54, 108, 4, 4);

  // 2. Shadow (48x24 at 128,0)
  const shadowGrad = ctx.createRadialGradient(152, 12, 2, 152, 12, 22);
  shadowGrad.addColorStop(0, 'rgba(0, 0, 0, 0.65)');
  shadowGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = shadowGrad;
  ctx.beginPath();
  ctx.ellipse(152, 12, 22, 10, 0, 0, Math.PI * 2);
  ctx.fill();

  const drawChar = (
    ox: number,
    oy: number,
    bodyColor: string,
    outlineColor: string,
    squashY: number,
    w = 24,
    h = 30,
  ) => {
    ctx.save();
    ctx.translate(ox + 24, oy + 44);
    ctx.scale(1, squashY);

    ctx.fillStyle = bodyColor;
    ctx.strokeStyle = outlineColor;
    ctx.lineWidth = 2;

    const hw = w * 0.5;
    ctx.beginPath();
    ctx.roundRect(-hw, -h, w, h, 8);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(2, -h + 8, 4, 5);
    ctx.fillRect(8, -h + 8, 4, 5);
    ctx.restore();
  };

  // Row y=128: Player frames (48x48 cells)
  drawChar(0, 128, '#38bdf8', '#e0f2fe', 1.0, 24, 32);
  drawChar(48, 128, '#38bdf8', '#e0f2fe', 0.9, 24, 32);

  // Row y=176: Normal Mob
  drawChar(0, 176, '#ef4444', '#7f1d1d', 1.0, 22, 24);
  drawChar(48, 176, '#ef4444', '#7f1d1d', 0.88, 22, 24);
  drawChar(96, 176, '#ffffff', '#ffffff', 1.0, 22, 24);

  // Row y=224: Fast Mob
  drawChar(0, 224, '#f59e0b', '#78350f', 1.0, 18, 22);
  drawChar(48, 224, '#f59e0b', '#78350f', 0.88, 18, 22);

  // Row y=272: Tank Mob
  drawChar(0, 272, '#a855f7', '#581c87', 1.0, 28, 34);
  drawChar(48, 272, '#a855f7', '#581c87', 0.92, 28, 34);

  // Row y=320: Projectiles (24x24)
  // Knife / Bolt at (0, 320) pointing right (+X)
  ctx.save();
  ctx.translate(12, 332);
  ctx.fillStyle = '#bae6fd';
  ctx.strokeStyle = '#0284c7';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(10, 0);
  ctx.lineTo(-7, -5);
  ctx.lineTo(-4, 0);
  ctx.lineTo(-7, 5);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  // Bomb at (24, 320)
  ctx.save();
  ctx.translate(36, 332);
  ctx.fillStyle = '#fb923c';
  ctx.strokeStyle = '#7c2d12';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(0, 0, 8, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#fef08a';
  ctx.beginPath();
  ctx.arc(-2, -3, 2.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Explosion ring at (0, 352) size 64x64
  const expGrad = ctx.createRadialGradient(32, 384, 4, 32, 384, 30);
  expGrad.addColorStop(0, 'rgba(254, 240, 138, 0.85)');
  expGrad.addColorStop(0.6, 'rgba(249, 115, 22, 0.6)');
  expGrad.addColorStop(1, 'rgba(239, 68, 68, 0)');
  ctx.fillStyle = expGrad;
  ctx.beginPath();
  ctx.arc(32, 384, 30, 0, Math.PI * 2);
  ctx.fill();

  // Row y=424: Pickups (24x24 cells)
  const drawGem = (ox: number, fill: string, stroke: string) => {
    ctx.save();
    ctx.translate(ox + 12, 436);
    ctx.fillStyle = fill;
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(0, -8);
    ctx.lineTo(6, 0);
    ctx.lineTo(0, 8);
    ctx.lineTo(-6, 0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  };
  drawGem(0, '#38bdf8', '#e0f2fe');   // Blue XP
  drawGem(24, '#4ade80', '#dcfce7');  // Green XP
  drawGem(48, '#f43f5e', '#ffe4e6');  // Red XP

  // Magnet at (72, 424)
  ctx.save();
  ctx.translate(84, 436);
  ctx.strokeStyle = '#ef4444';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(0, 1, 6, Math.PI, 0, false);
  ctx.stroke();
  ctx.fillStyle = '#e2e8f0';
  ctx.fillRect(-8, 1, 4, 5);
  ctx.fillRect(4, 1, 4, 5);
  ctx.restore();

  // Heal cross at (96, 424)
  ctx.save();
  ctx.translate(108, 436);
  ctx.fillStyle = '#22c55e';
  ctx.fillRect(-7, -3, 14, 6);
  ctx.fillRect(-3, -7, 6, 14);
  ctx.restore();

  const baseTexture = Texture.from(canvas);
  const sub = (x: number, y: number, w: number, h: number) =>
    new Texture({ source: baseTexture.source, frame: new Rectangle(x, y, w, h) });

  return {
    baseTexture,
    groundTile: sub(0, 0, 128, 128),
    shadow: sub(128, 0, 48, 24),
    player: [sub(0, 128, 48, 48), sub(48, 128, 48, 48)],
    enemies: {
      normal: [sub(0, 176, 48, 48), sub(48, 176, 48, 48)],
      flash: sub(96, 176, 48, 48),
      fast: [sub(0, 224, 48, 48), sub(48, 224, 48, 48)],
      tank: [sub(0, 272, 48, 48), sub(48, 272, 48, 48)],
    },
    projectiles: {
      knife: sub(0, 320, 24, 24),
      bomb: sub(24, 320, 24, 24),
      explosion: sub(0, 352, 64, 64),
    },
    pickups: {
      gems: [sub(0, 424, 24, 24), sub(24, 424, 24, 24), sub(48, 424, 24, 24)],
      magnet: sub(72, 424, 24, 24),
      heal: sub(96, 424, 24, 24),
    },
  };
}
