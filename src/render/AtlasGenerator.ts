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
    boss: [Texture, Texture];
  };
  projectiles: {
    knife: Texture;
    bomb: Texture;
    explosion: Texture;
    orbit: Texture;
    slash: Texture;
    lightning: Texture;
    boomerang: Texture;
    enemyOrb: Texture;
  };
  pickups: {
    gems: [Texture, Texture, Texture];
    magnet: Texture;
    heal: Texture;
  };
  vfx: {
    poison: Texture;
    blood: Texture;
    heal: Texture;
    wind: Texture;
    fire: Texture;
  };
}

/**
 * Generates a single packed 512x512 Canvas2D sprite atlas at startup.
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
    isBoss = false,
  ) => {
    ctx.save();
    ctx.translate(ox + 24, oy + 44);
    ctx.scale(1, squashY);

    ctx.fillStyle = bodyColor;
    ctx.strokeStyle = outlineColor;
    ctx.lineWidth = isBoss ? 3 : 2;

    const hw = w * 0.5;
    ctx.beginPath();
    ctx.roundRect(-hw, -h, w, h, 8);
    ctx.fill();
    ctx.stroke();

    if (isBoss) {
      // Crown / horns for Boss
      ctx.fillStyle = '#facc15';
      ctx.beginPath();
      ctx.moveTo(-10, -h);
      ctx.lineTo(-14, -h - 8);
      ctx.lineTo(-4, -h);
      ctx.lineTo(0, -h - 10);
      ctx.lineTo(4, -h);
      ctx.lineTo(14, -h - 8);
      ctx.lineTo(10, -h);
      ctx.fill();
    }

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(2, -h + 8, 4, 5);
    ctx.fillRect(8, -h + 8, 4, 5);
    ctx.restore();
  };

  // Row y=128: Player frames (48x48 cells)
  drawChar(0, 128, '#38bdf8', '#e0f2fe', 1.0, 24, 32);
  drawChar(48, 128, '#38bdf8', '#e0f2fe', 0.9, 24, 32);

  // Row y=176: Normal Mob + Flash
  drawChar(0, 176, '#ef4444', '#7f1d1d', 1.0, 22, 24);
  drawChar(48, 176, '#ef4444', '#7f1d1d', 0.88, 22, 24);
  drawChar(96, 176, '#ffffff', '#ffffff', 1.0, 22, 24);

  // Row y=224: Fast Mob
  drawChar(0, 224, '#f59e0b', '#78350f', 1.0, 18, 22);
  drawChar(48, 224, '#f59e0b', '#78350f', 0.88, 18, 22);

  // Row y=272: Tank Mob & Boss
  drawChar(0, 272, '#a855f7', '#581c87', 1.0, 28, 34);
  drawChar(48, 272, '#a855f7', '#581c87', 0.92, 28, 34);
  drawChar(96, 272, '#dc2626', '#fef08a', 1.0, 32, 34, true);
  drawChar(144, 272, '#dc2626', '#fef08a', 0.92, 32, 34, true);

  // Row y=320: Small Projectiles (24x24)
  // 0: Knife (0, 320)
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

  // 1: Bomb (24, 320)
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

  // 2: Orbit Saw/Blade (48, 320)
  ctx.save();
  ctx.translate(60, 332);
  ctx.fillStyle = '#c084fc';
  ctx.strokeStyle = '#faf5ff';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2;
    const r = k % 2 === 0 ? 10 : 5;
    if (k === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
    else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  // 3: Boomerang Axe/Scythe (72, 320)
  ctx.save();
  ctx.translate(84, 332);
  ctx.fillStyle = '#34d399';
  ctx.strokeStyle = '#ecfdf5';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(0, 0, 9, -Math.PI * 0.75, Math.PI * 0.75);
  ctx.arc(-3, 0, 6, Math.PI * 0.65, -Math.PI * 0.65, true);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  // 4: Enemy Ranged Orb (96, 320)
  ctx.save();
  ctx.translate(108, 332);
  ctx.fillStyle = '#f43f5e';
  ctx.strokeStyle = '#fecdd3';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(0, 0, 7, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(0, 0, 3, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Row y=352: VFX (64x64)
  // Explosion ring at (0, 352)
  const expGrad = ctx.createRadialGradient(32, 384, 4, 32, 384, 30);
  expGrad.addColorStop(0, 'rgba(254, 240, 138, 0.85)');
  expGrad.addColorStop(0.6, 'rgba(249, 115, 22, 0.6)');
  expGrad.addColorStop(1, 'rgba(239, 68, 68, 0)');
  ctx.fillStyle = expGrad;
  ctx.beginPath();
  ctx.arc(32, 384, 30, 0, Math.PI * 2);
  ctx.fill();

  // Whip/Slash arc at (64, 352) 64x64
  ctx.save();
  ctx.translate(96, 384);
  ctx.strokeStyle = '#f8fafc';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.arc(-8, 0, 26, -Math.PI * 0.42, Math.PI * 0.42);
  ctx.stroke();
  ctx.strokeStyle = '#38bdf8';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(-6, 0, 28, -Math.PI * 0.45, Math.PI * 0.45);
  ctx.stroke();
  ctx.restore();

  // Lightning bolt pillar at (128, 352) 32x64
  ctx.save();
  ctx.fillStyle = 'rgba(125, 211, 252, 0.45)';
  ctx.fillRect(136, 352, 16, 64);
  ctx.strokeStyle = '#fef08a';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(144, 352);
  ctx.lineTo(138, 372);
  ctx.lineTo(150, 388);
  ctx.lineTo(142, 416);
  ctx.stroke();
  ctx.restore();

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
  drawGem(0, '#38bdf8', '#e0f2fe');
  drawGem(24, '#4ade80', '#dcfce7');
  drawGem(48, '#f43f5e', '#ffe4e6');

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

  // Row y=456: Status VFX particles (16x16 cells)
  // 0: Poison bubble (0, 456)
  ctx.save();
  ctx.translate(8, 464);
  ctx.fillStyle = 'rgba(132, 204, 22, 0.75)';
  ctx.strokeStyle = '#bef264';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(0, 0, 5, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#ecfccb';
  ctx.fillRect(-2, -3, 2, 2);
  ctx.restore();

  // 1: Blood droplet (16, 456)
  ctx.save();
  ctx.translate(24, 464);
  ctx.fillStyle = '#dc2626';
  ctx.beginPath();
  ctx.arc(0, 1, 4, 0, Math.PI * 2);
  ctx.moveTo(-3, 0);
  ctx.lineTo(0, -6);
  ctx.lineTo(3, 0);
  ctx.fill();
  ctx.restore();

  // 2: Heal small cross (32, 456)
  ctx.save();
  ctx.translate(40, 464);
  ctx.fillStyle = '#4ade80';
  ctx.fillRect(-5, -2, 10, 4);
  ctx.fillRect(-2, -5, 4, 10);
  ctx.restore();

  // 3: Wind streak (48, 456)
  ctx.save();
  ctx.translate(56, 464);
  ctx.strokeStyle = '#99f6e4';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-6, 2);
  ctx.lineTo(0, -2);
  ctx.lineTo(6, 2);
  ctx.stroke();
  ctx.restore();

  // 4: Fire ember (64, 456)
  ctx.save();
  ctx.translate(72, 464);
  ctx.fillStyle = '#fb923c';
  ctx.beginPath();
  ctx.arc(0, 0, 4.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#fef08a';
  ctx.beginPath();
  ctx.arc(0, 0, 2, 0, Math.PI * 2);
  ctx.fill();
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
      boss: [sub(96, 272, 48, 48), sub(144, 272, 48, 48)],
    },
    projectiles: {
      knife: sub(0, 320, 24, 24),
      bomb: sub(24, 320, 24, 24),
      orbit: sub(48, 320, 24, 24),
      boomerang: sub(72, 320, 24, 24),
      explosion: sub(0, 352, 64, 64),
      slash: sub(64, 352, 64, 64),
      lightning: sub(128, 352, 32, 64),
      enemyOrb: sub(96, 320, 24, 24),
    },
    pickups: {
      gems: [sub(0, 424, 24, 24), sub(24, 424, 24, 24), sub(48, 424, 24, 24)],
      magnet: sub(72, 424, 24, 24),
      heal: sub(96, 424, 24, 24),
    },
    vfx: {
      poison: sub(0, 456, 16, 16),
      blood: sub(16, 456, 16, 16),
      heal: sub(32, 456, 16, 16),
      wind: sub(48, 456, 16, 16),
      fire: sub(64, 456, 16, 16),
    },
  };
}
