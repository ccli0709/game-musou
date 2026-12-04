import { PRNG } from '../core/PRNG.ts';
import { FloorStyleId } from '../data/types.ts';

export const FLOOR_STYLE_DEFS: { id: FloorStyleId; label: string }[] = [
  { id: 'grass', label: '草皮 (Grass)' },
  { id: 'sand', label: '沙地 (Sand)' },
  { id: 'badlands', label: '惡地 (Badlands)' },
  { id: 'old_tile', label: '老舊地磚 (Old Tile)' },
];

const PALETTES: Record<
  FloorStyleId,
  { base: string; alt: string; accent: string; dark: string }
> = {
  grass: { base: '#1e2b22', alt: '#243529', accent: '#36533c', dark: '#17211a' },
  sand: { base: '#5c4d35', alt: '#6b5a3e', accent: '#85704e', dark: '#473a27' },
  badlands: { base: '#3d241c', alt: '#4a2b21', accent: '#6b3b2b', dark: '#291712' },
  old_tile: { base: '#2b3038', alt: '#343a44', accent: '#47505e', dark: '#1e2228' },
};

/**
 * Draws one of 6 decorative tile variants for the given floor style at (ox, oy).
 */
export function drawFloorTileVariant(
  ctx: CanvasRenderingContext2D,
  style: FloorStyleId,
  variant: number,
  ox: number,
  oy: number,
  size: number,
): void {
  const pal = PALETTES[style] ?? PALETTES.grass;
  const v = ((variant % 6) + 6) % 6;

  // Base fill
  ctx.fillStyle = v % 2 === 0 ? pal.base : pal.alt;
  ctx.fillRect(ox, oy, size, size);

  ctx.save();
  ctx.translate(ox, oy);

  if (style === 'grass') {
    if (v === 0) {
      // Subtle grass blades
      ctx.fillStyle = pal.accent;
      ctx.fillRect(14, 18, 2, 6);
      ctx.fillRect(18, 20, 2, 4);
      ctx.fillRect(42, 40, 2, 6);
    } else if (v === 1) {
      // Clover cluster
      ctx.fillStyle = pal.accent;
      ctx.beginPath();
      ctx.arc(24, 24, 3, 0, Math.PI * 2);
      ctx.arc(29, 24, 3, 0, Math.PI * 2);
      ctx.arc(26, 20, 3, 0, Math.PI * 2);
      ctx.fill();
    } else if (v === 2) {
      // Small pebbles
      ctx.fillStyle = '#4b5563';
      ctx.beginPath();
      ctx.ellipse(40, 18, 4, 3, 0, 0, Math.PI * 2);
      ctx.ellipse(46, 22, 2.5, 2, 0, 0, Math.PI * 2);
      ctx.fill();
    } else if (v === 3) {
      // Wildflower dots
      ctx.fillStyle = '#fde047';
      ctx.fillRect(18, 42, 3, 3);
      ctx.fillStyle = '#f472b6';
      ctx.fillRect(46, 16, 3, 3);
    } else if (v === 4) {
      // Soil patch
      ctx.fillStyle = pal.dark;
      ctx.beginPath();
      ctx.ellipse(32, 34, 12, 7, 0.2, 0, Math.PI * 2);
      ctx.fill();
    } else {
      // Dense tuft
      ctx.fillStyle = pal.accent;
      ctx.fillRect(28, 26, 2, 8);
      ctx.fillRect(32, 24, 2, 10);
      ctx.fillRect(36, 27, 2, 7);
    }
  } else if (style === 'sand') {
    if (v === 0) {
      // Wind ripple
      ctx.strokeStyle = pal.accent;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(8, 22);
      ctx.quadraticCurveTo(32, 16, 56, 22);
      ctx.stroke();
    } else if (v === 1) {
      // Double ripple
      ctx.strokeStyle = pal.dark;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(10, 44);
      ctx.quadraticCurveTo(32, 38, 54, 44);
      ctx.stroke();
    } else if (v === 2) {
      // Desert gravel
      ctx.fillStyle = pal.dark;
      ctx.fillRect(16, 18, 4, 3);
      ctx.fillRect(42, 48, 3, 3);
      ctx.fillRect(30, 28, 3, 2);
    } else if (v === 3) {
      // Sun-baked dune shadow
      ctx.fillStyle = pal.accent;
      ctx.beginPath();
      ctx.ellipse(32, 32, 14, 6, -0.25, 0, Math.PI * 2);
      ctx.fill();
    } else if (v === 4) {
      // Dry scrub twig
      ctx.strokeStyle = '#3f2e1d';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(26, 42);
      ctx.lineTo(32, 30);
      ctx.lineTo(38, 34);
      ctx.stroke();
    } else {
      // Fine speckles
      ctx.fillStyle = pal.accent;
      ctx.fillRect(12, 12, 2, 2);
      ctx.fillRect(48, 24, 2, 2);
      ctx.fillRect(22, 50, 2, 2);
    }
  } else if (style === 'badlands') {
    if (v === 0) {
      // Cracked earth Y-split
      ctx.strokeStyle = pal.dark;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(16, 14);
      ctx.lineTo(32, 32);
      ctx.lineTo(50, 28);
      ctx.moveTo(32, 32);
      ctx.lineTo(28, 52);
      ctx.stroke();
    } else if (v === 1) {
      // Scorched ash pit
      ctx.fillStyle = pal.dark;
      ctx.beginPath();
      ctx.ellipse(32, 32, 13, 9, 0.3, 0, Math.PI * 2);
      ctx.fill();
    } else if (v === 2) {
      // Red rock shards
      ctx.fillStyle = pal.accent;
      ctx.beginPath();
      ctx.moveTo(20, 44);
      ctx.lineTo(26, 30);
      ctx.lineTo(34, 42);
      ctx.closePath();
      ctx.fill();
    } else if (v === 3) {
      // Ember glow crack
      ctx.strokeStyle = '#ea580c';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(18, 42);
      ctx.lineTo(36, 34);
      ctx.lineTo(44, 20);
      ctx.stroke();
    } else if (v === 4) {
      // Obsidian pebbles
      ctx.fillStyle = '#18181b';
      ctx.fillRect(18, 22, 5, 4);
      ctx.fillRect(44, 40, 4, 4);
    } else {
      // Horizontal fissure
      ctx.strokeStyle = pal.dark;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(8, 30);
      ctx.lineTo(28, 34);
      ctx.lineTo(54, 28);
      ctx.stroke();
    }
  } else {
    // old_tile
    ctx.strokeStyle = pal.dark;
    ctx.lineWidth = 2;
    ctx.strokeRect(1, 1, size - 2, size - 2);

    if (v === 0) {
      // Clean bevelled stone
      ctx.strokeStyle = pal.accent;
      ctx.lineWidth = 1;
      ctx.strokeRect(4, 4, size - 8, size - 8);
    } else if (v === 1) {
      // Diagonal crack
      ctx.strokeStyle = pal.dark;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(10, 12);
      ctx.lineTo(30, 34);
      ctx.lineTo(48, 44);
      ctx.stroke();
    } else if (v === 2) {
      // Mossy corner
      ctx.fillStyle = '#365314';
      ctx.beginPath();
      ctx.arc(10, 10, 8, 0, Math.PI * 0.5);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(52, 50, 7, Math.PI, Math.PI * 1.5);
      ctx.fill();
    } else if (v === 3) {
      // Sub-grid 2x2 brick
      ctx.strokeStyle = pal.dark;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(size * 0.5, 0);
      ctx.lineTo(size * 0.5, size);
      ctx.moveTo(0, size * 0.5);
      ctx.lineTo(size, size * 0.5);
      ctx.stroke();
    } else if (v === 4) {
      // Chipped stone corner
      ctx.fillStyle = pal.dark;
      ctx.beginPath();
      ctx.moveTo(size, 0);
      ctx.lineTo(size - 16, 0);
      ctx.lineTo(size, 16);
      ctx.closePath();
      ctx.fill();
    } else {
      // Worn center depression
      ctx.fillStyle = pal.accent;
      ctx.fillRect(16, 16, size - 32, size - 32);
    }
  }

  ctx.restore();
}

/**
 * Builds a seamless 512x512 (8x8 grid of 64px tiles) canvas for TilingSprite.
 * Uses deterministic PRNG so the layout matches between CMS preview and game.
 */
export function createFloorTextureCanvas(
  style: FloorStyleId = 'grass',
  variant = -1,
  seed = 1024,
): HTMLCanvasElement {
  const tileSize = 64;
  const cols = 8;
  const canvas = document.createElement('canvas');
  canvas.width = tileSize * cols;
  canvas.height = tileSize * cols;
  const ctx = canvas.getContext('2d')!;
  const prng = new PRNG(seed);

  for (let gy = 0; gy < cols; gy++) {
    for (let gx = 0; gx < cols; gx++) {
      const v = variant >= 0 && variant < 6 ? variant : Math.floor(prng.next() * 6);
      drawFloorTileVariant(ctx, style, v, gx * tileSize, gy * tileSize, tileSize);
    }
  }

  return canvas;
}
